import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import Wallet from "@/models/Wallet";
import Category from "@/models/Category";
import { initializeWalletBalance } from "@/lib/wallet-balance";
import { normalizeBatchItems } from "@/lib/transaction-batch";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });

  let session: mongoose.ClientSession | undefined;
  let failureMessage = "";
  try {
    const body = await req.json();
    const walletId = typeof body.wallet_id === "string" ? body.wallet_id : "";
    const batchId = typeof body.batch_id === "string" ? body.batch_id : "";
    const normalized = normalizeBatchItems(body.transactions);

    if (!mongoose.Types.ObjectId.isValid(walletId)) {
      return NextResponse.json({ message: "Ví đã chọn không hợp lệ." }, { status: 400 });
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(batchId)) {
      return NextResponse.json({ message: "Mã lô giao dịch không hợp lệ." }, { status: 400 });
    }
    if (!normalized.ok) return NextResponse.json({ message: normalized.error }, { status: 400 });

    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const sourceId = new mongoose.Types.ObjectId(walletId);
    const categoryNames = [...new Set(normalized.items.map((item) => item.category))];
    let savedTransactions: any[] = [];
    let duplicate = false;

    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      savedTransactions = [];
      duplicate = false;
      failureMessage = "";
      const existing = await Transaction.find({ user_id: ownerId, batch_id: batchId }).sort({ batch_index: 1 }).session(session!);
      if (existing.length > 0) {
        const sameBatch = existing.length === normalized.items.length && existing.every((record: any, index: number) => {
          const item = normalized.items[index];
          return String(record.wallet_id) === walletId &&
            Number(record.amount) === item.amount &&
            record.type === item.type &&
            record.category === item.category &&
            String(record.description || "") === item.description &&
            new Date(record.date).getTime() === item.date.getTime();
        });
        if (!sameBatch) {
          failureMessage = "Mã lô này đã được sử dụng cho một danh sách giao dịch khác.";
          throw new Error("BATCH_ID_CONFLICT");
        }
        savedTransactions = existing;
        duplicate = true;
        return;
      }

      const categories = await Category.find({
        user_id: ownerId,
        name: { $in: categoryNames }
      }).session(session!).lean();
      const categoryKeys = new Set(categories.map((category: any) => String(category.type) + "::" + String(category.name)));
      const allCategoriesMatch = normalized.items.every((item) => categoryKeys.has(item.type + "::" + item.category));
      if (!allCategoriesMatch) {
        failureMessage = "Danh mục giao dịch không tồn tại hoặc không đúng loại thu/chi.";
        throw new Error("INVALID_BATCH_CATEGORY");
      }

      const sourceQuery = Wallet.findOne({ _id: sourceId, user_id: ownerId });
      const source = await sourceQuery.session(session!);
      if (!source) {
        failureMessage = "Không tìm thấy ví thuộc tài khoản của bạn.";
        throw new Error("BATCH_WALLET_NOT_FOUND");
      }

      await initializeWalletBalance(source, session!);

      const records = normalized.items.map((item, index) => ({
        user_id: ownerId,
        wallet_id: sourceId,
        category: item.category,
        amount: item.amount,
        type: item.type,
        description: item.description,
        date: item.date,
        batch_id: batchId,
        batch_index: index
      }));

      // Persist the batch first. If inserting any row fails, the wallet balance
      // has not been touched; the MongoDB transaction also protects later steps.
      savedTransactions = await Transaction.insertMany(records, { session: session!, ordered: true });

      const updatedWallet = await Wallet.findOneAndUpdate(
        { _id: sourceId, user_id: ownerId },
        { $inc: { balance: normalized.walletDelta } },
        { returnDocument: "after", session }
      );
      if (!updatedWallet) {
        failureMessage = "Không thể cập nhật số dư ví.";
        throw new Error("BATCH_WALLET_UPDATE_FAILED");
      }
    });

    if (failureMessage) return NextResponse.json({ message: failureMessage }, { status: 400 });
    return NextResponse.json({
      transactions: savedTransactions,
      count: savedTransactions.length,
      duplicate,
      totals: {
        income: normalized.items.filter((item) => item.type === "Income").reduce((sum, item) => sum + item.amount, 0),
        expense: normalized.items.filter((item) => item.type === "Expense").reduce((sum, item) => sum + item.amount, 0),
        net: normalized.walletDelta
      }
    }, { status: duplicate ? 200 : 201 });
  } catch (error) {
    if (failureMessage) return NextResponse.json({ message: failureMessage }, { status: 400 });
    console.error("POST /api/transactions/batch error:", error);
    if (error instanceof mongoose.Error.ValidationError || error instanceof RangeError) {
      return NextResponse.json({ message: "Dữ liệu giao dịch không hợp lệ." }, { status: 400 });
    }
    return NextResponse.json({
      message: "Không thể lưu nhóm giao dịch. Hãy thử lại; hệ thống sẽ tránh ghi trùng nếu lần lưu trước đã thành công."
    }, { status: 500 });
  } finally {
    if (session) await session.endSession();
  }
}

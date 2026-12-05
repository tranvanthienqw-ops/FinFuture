import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import Wallet from "@/models/Wallet";
import mongoose from "mongoose";
import { initializeWalletBalance } from "@/lib/wallet-balance";

export async function GET(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    await dbConnect();
    const { searchParams } = new URL(req.url);
    const walletId = searchParams.get("wallet_id");
    const ownerId = new mongoose.Types.ObjectId(userId);
    const query: Record<string, any> = { user_id: ownerId };
    if (walletId) {
      if (!mongoose.Types.ObjectId.isValid(walletId)) {
        return NextResponse.json({ message: "Ví không hợp lệ" }, { status: 400 });
      }
      const id = new mongoose.Types.ObjectId(walletId);
      query.$or = [{ wallet_id: id }, { transfer_to_wallet_id: id }];
    }
    const transactions = await Transaction.find(query)
      .select("_id amount date type category description wallet_id transfer_to_wallet_id batch_id batch_index")
      .sort({ date: -1 })
      .lean();
    return NextResponse.json(transactions);
  } catch (error) {
    console.error("GET /api/transactions error:", error);
    return NextResponse.json({ message: "Không thể tải giao dịch" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
  let session: mongoose.ClientSession | undefined;
  let walletMissing = false;
  try {
    const body = await req.json();
    const walletId = typeof body.wallet_id === "string" ? body.wallet_id : "";
    const transferToId = typeof body.transfer_to_wallet_id === "string" ? body.transfer_to_wallet_id : "";
    const amount = Number(body.amount);
    const type = body.type;
    const category = type === "Transfer" ? "Chuyển tiền" : (typeof body.category === "string" ? body.category.trim() : "");
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 500) : "";
    const date = body.date ? new Date(body.date) : new Date();

    if (!mongoose.Types.ObjectId.isValid(walletId) || !Number.isFinite(amount) || amount <= 0 ||
        !["Income", "Expense", "Transfer"].includes(type) || !category || category.length > 80 ||
        Number.isNaN(date.getTime())) {
      return NextResponse.json({ message: "Thông tin giao dịch không hợp lệ" }, { status: 400 });
    }
    if (type === "Transfer" && (!mongoose.Types.ObjectId.isValid(transferToId) || transferToId === walletId)) {
      return NextResponse.json({ message: "Hãy chọn một ví nhận khác với ví nguồn" }, { status: 400 });
    }

    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const sourceId = new mongoose.Types.ObjectId(walletId);
    const destinationId = type === "Transfer" ? new mongoose.Types.ObjectId(transferToId) : null;
    let created: any = null;
    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const source = await Wallet.findOne({ _id: sourceId, user_id: ownerId }).session(session!);
      if (!source) { walletMissing = true; throw new Error("WALLET_NOT_FOUND"); }
      await initializeWalletBalance(source, session!);
      const destination = destinationId
        ? await Wallet.findOne({ _id: destinationId, user_id: ownerId }).session(session!)
        : null;
      if (destinationId && !destination) { walletMissing = true; throw new Error("DESTINATION_WALLET_NOT_FOUND"); }
      if (destination) await initializeWalletBalance(destination, session!);

      const sourceChange = type === "Income" ? amount : -amount;
      const updatedSource = await Wallet.findOneAndUpdate(
        { _id: sourceId, user_id: ownerId },
        { $inc: { balance: sourceChange } }, { returnDocument: "after", session }
      );
      if (!updatedSource) { walletMissing = true; throw new Error("WALLET_UPDATE_FAILED"); }
      if (destinationId) {
        const updatedDestination = await Wallet.findOneAndUpdate(
          { _id: destinationId, user_id: ownerId },
          { $inc: { balance: amount } }, { returnDocument: "after", session }
        );
        if (!updatedDestination) { walletMissing = true; throw new Error("DESTINATION_UPDATE_FAILED"); }
      }

      const [record] = await Transaction.create([{
        user_id: ownerId, wallet_id: sourceId, transfer_to_wallet_id: destinationId,
        category, amount, type, description, date
      }], { session, ordered: true });
      created = record;
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/transactions error:", error);
    if (walletMissing) return NextResponse.json({ message: "Không tìm thấy ví thuộc tài khoản này" }, { status: 404 });
    if (error instanceof mongoose.Error.ValidationError || error instanceof RangeError) {
      return NextResponse.json({ message: "Dữ liệu giao dịch không hợp lệ" }, { status: 400 });
    }
    return NextResponse.json({ message: "Không thể tạo giao dịch. Hãy kiểm tra kết nối cơ sở dữ liệu." }, { status: 500 });
  } finally {
    if (session) await session.endSession();
  }
}

import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import Wallet from "@/models/Wallet";
import mongoose from "mongoose";
import { initializeWalletBalance } from "@/lib/wallet-balance";

type RouteContext = { params: Promise<{ id: string }> };

function effectsFor(tx: any) {
  const amount = Number(tx.amount);
  if (tx.type === "Income") return new Map([[String(tx.wallet_id), amount]]);
  if (tx.type === "Expense") return new Map([[String(tx.wallet_id), -amount]]);
  if (tx.type === "Transfer") return new Map([
    [String(tx.wallet_id), -amount],
    [String(tx.transfer_to_wallet_id), amount]
  ]);
  return new Map<string, number>();
}

function mergeEffects(target: Map<string, number>, source: Map<string, number>, multiplier: number) {
  for (const [walletId, amount] of source) target.set(walletId, (target.get(walletId) || 0) + amount * multiplier);
}

async function applyWalletEffects(ownerId: mongoose.Types.ObjectId, effects: Map<string, number>, session: mongoose.ClientSession) {
  for (const [walletId, delta] of effects) {
    if (!delta) continue;
    if (!mongoose.Types.ObjectId.isValid(walletId)) throw new Error("INVALID_WALLET_REFERENCE");
    const wallet = await Wallet.findOne({ _id: new mongoose.Types.ObjectId(walletId), user_id: ownerId }).session(session);
    if (!wallet) throw new Error("WALLET_NOT_FOUND");
    await initializeWalletBalance(wallet, session);
    const updated = await Wallet.findOneAndUpdate(
      { _id: wallet._id, user_id: ownerId },
      { $inc: { balance: delta } },
      { returnDocument: "after", session }
    );
    if (!updated) throw new Error("WALLET_UPDATE_FAILED");
  }
}

export async function PUT(req: Request, { params }: RouteContext) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ message: "Giao dịch không hợp lệ" }, { status: 400 });

  let session: mongoose.ClientSession | undefined;
  let notFound = false;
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
    session = await mongoose.startSession();
    let updatedTransaction: any = null;

    await session.withTransaction(async () => {
      const transaction = await Transaction.findOne({
        _id: new mongoose.Types.ObjectId(id), user_id: ownerId
      }).session(session!);
      if (!transaction) { notFound = true; throw new Error("TRANSACTION_NOT_FOUND"); }

      const effects = new Map<string, number>();
      mergeEffects(effects, effectsFor(transaction), -1);
      const replacement = {
        wallet_id: walletId,
        transfer_to_wallet_id: type === "Transfer" ? transferToId : null,
        type,
        amount,
      };
      mergeEffects(effects, effectsFor(replacement), 1);
      await applyWalletEffects(ownerId, effects, session!);

      transaction.wallet_id = new mongoose.Types.ObjectId(walletId);
      transaction.transfer_to_wallet_id = type === "Transfer" ? new mongoose.Types.ObjectId(transferToId) : null;
      transaction.category = category;
      transaction.amount = amount;
      transaction.type = type;
      transaction.description = description;
      transaction.date = date;
      await transaction.save({ session: session! });
      updatedTransaction = transaction;
    });
    return NextResponse.json(updatedTransaction);
  } catch (error) {
    console.error("PUT /api/transactions/[id] error:", error);
    if (notFound) return NextResponse.json({ message: "Không tìm thấy giao dịch" }, { status: 404 });
    if (walletMissing || (error instanceof Error && error.message.includes("WALLET"))) {
      return NextResponse.json({ message: "Không tìm thấy ví thuộc tài khoản này" }, { status: 404 });
    }
    if (error instanceof mongoose.Error.ValidationError || error instanceof RangeError) {
      return NextResponse.json({ message: "Dữ liệu giao dịch không hợp lệ" }, { status: 400 });
    }
    return NextResponse.json({ message: "Không thể cập nhật giao dịch. Hãy thử lại." }, { status: 500 });
  } finally {
    if (session) await session.endSession();
  }
}

export async function DELETE(_req: Request, { params }: RouteContext) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ message: "Giao dịch không hợp lệ" }, { status: 400 });

  let session: mongoose.ClientSession | undefined;
  let notFound = false;
  try {
    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const transaction = await Transaction.findOne({
        _id: new mongoose.Types.ObjectId(id), user_id: ownerId
      }).session(session!);
      if (!transaction) { notFound = true; throw new Error("TRANSACTION_NOT_FOUND"); }

      const reversal = new Map<string, number>();
      mergeEffects(reversal, effectsFor(transaction), -1);
      await applyWalletEffects(ownerId, reversal, session!);

      await Transaction.deleteOne({ _id: transaction._id, user_id: ownerId }).session(session!);
    });
    return NextResponse.json({ message: "Đã xóa giao dịch và cập nhật số dư ví" });
  } catch (error) {
    console.error("DELETE /api/transactions/[id] error:", error);
    if (notFound) return NextResponse.json({ message: "Không tìm thấy giao dịch" }, { status: 404 });
    if (error instanceof Error && error.message.includes("WALLET")) {
      return NextResponse.json({ message: "Không tìm thấy ví thuộc tài khoản này" }, { status: 404 });
    }
    return NextResponse.json({ message: "Không thể xóa giao dịch. Hãy thử lại." }, { status: 500 });
  } finally {
    if (session) await session.endSession();
  }
}

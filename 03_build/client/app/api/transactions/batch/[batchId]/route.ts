import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import Wallet from "@/models/Wallet";
import { initializeWalletBalance } from "@/lib/wallet-balance";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ batchId: string }> }
) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });

  const { batchId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(batchId)) {
    return NextResponse.json({ message: "Mã lô giao dịch không hợp lệ." }, { status: 400 });
  }

  let session: mongoose.ClientSession | undefined;
  let failureMessage = "";
  let failureStatus = 400;
  let deletedCount = 0;
  let net = 0;

  try {
    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      failureMessage = "";
      failureStatus = 400;
      deletedCount = 0;
      net = 0;
      const records = await Transaction.find({ user_id: ownerId, batch_id: batchId }).session(session!);
      if (records.length === 0) {
        failureMessage = "Không tìm thấy nhóm giao dịch hoặc nhóm này đã được hoàn tác.";
        failureStatus = 404;
        throw new Error("BATCH_NOT_FOUND");
      }

      const walletReversals = new Map<string, { walletId: mongoose.Types.ObjectId; amount: number }>();
      for (const record of records) {
        const walletId = new mongoose.Types.ObjectId(String(record.wallet_id));
        const key = walletId.toString();
        const reversal = record.type === "Income" ? -Number(record.amount) : Number(record.amount);
        const current = walletReversals.get(key) || { walletId, amount: 0 };
        current.amount += reversal;
        walletReversals.set(key, current);
        net += record.type === "Income" ? Number(record.amount) : -Number(record.amount);
      }

      for (const entry of walletReversals.values()) {
        const walletQuery = Wallet.findOne({ _id: entry.walletId, user_id: ownerId });
        const wallet = await walletQuery.session(session!);
        if (!wallet) {
          failureMessage = "Không tìm thấy ví liên quan. Không có giao dịch nào bị xoá.";
          failureStatus = 404;
          throw new Error("BATCH_UNDO_WALLET_NOT_FOUND");
        }

        await initializeWalletBalance(wallet, session!);
        const updated = await Wallet.findOneAndUpdate(
          { _id: entry.walletId, user_id: ownerId },
          { $inc: { balance: entry.amount } },
          { returnDocument: "after", session }
        );
        if (!updated) {
          failureMessage = "Không thể hoàn lại số dư ví. Không có giao dịch nào bị xoá.";
          throw new Error("BATCH_UNDO_WALLET_UPDATE_FAILED");
        }
      }

      const deletion = await Transaction.deleteMany({ user_id: ownerId, batch_id: batchId }, { session });
      deletedCount = deletion.deletedCount || 0;
    });

    if (failureMessage) return NextResponse.json({ message: failureMessage }, { status: failureStatus });
    return NextResponse.json({ success: true, batch_id: batchId, count: deletedCount, net });
  } catch (error) {
    if (failureMessage) return NextResponse.json({ message: failureMessage }, { status: failureStatus });
    console.error("DELETE /api/transactions/batch error:", error);
    return NextResponse.json({ message: "Không thể hoàn tác nhóm giao dịch." }, { status: 500 });
  } finally {
    if (session) await session.endSession();
  }
}

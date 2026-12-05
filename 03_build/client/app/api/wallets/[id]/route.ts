import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Wallet from "@/models/Wallet";
import Transaction from "@/models/Transaction";
import SavingPlan from "@/models/SavingPlan";
import mongoose from "mongoose";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: "ID ví không hợp lệ" }, { status: 400 });
    }

    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const walletId = new mongoose.Types.ObjectId(id);
    const wallet = await Wallet.findOne({ _id: walletId, user_id: ownerId });
    if (!wallet) return NextResponse.json({ message: "Không tìm thấy ví" }, { status: 404 });

    const [transactionCount, savingCount] = await Promise.all([
      Transaction.countDocuments({ user_id: ownerId, $or: [{ wallet_id: walletId }, { transfer_to_wallet_id: walletId }] }),
      SavingPlan.countDocuments({ user_id: ownerId, wallet_id: walletId })
    ]);
    if (savingCount > 0) {
      return NextResponse.json({ message: "Ví này đang được " + savingCount + " khoản tiết kiệm sử dụng. Hãy xoá hoặc chuyển các khoản tiết kiệm trước khi xoá ví." }, { status: 409 });
    }
    if (transactionCount > 0) {
      return NextResponse.json({
        message: "Ví này đang có " + transactionCount + " giao dịch. Hãy xử lý hoặc chuyển các giao dịch sang ví khác trước khi xoá để không mất lịch sử tài chính."
      }, { status: 409 });
    }

    await Wallet.deleteOne({ _id: walletId, user_id: ownerId });
    return NextResponse.json({ success: true, id });
  } catch (error) {
    console.error("DELETE /api/wallets/[id] error:", error);
    return NextResponse.json({ message: "Không thể xoá ví" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import SavingPlan from "@/models/SavingPlan";
import Wallet from "@/models/Wallet";

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    await dbConnect();
    const plans = await SavingPlan.find({ user_id: new mongoose.Types.ObjectId(userId) }).sort({ maturity_date: 1 }).lean();
    return NextResponse.json(plans);
  } catch (error) {
    console.error("GET /api/savings error:", error);
    return NextResponse.json({ message: "Không thể tải khoản tiết kiệm" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const walletId = typeof body.wallet_id === "string" ? body.wallet_id : "";
    const principal = Number(body.principal);
    const maturityAmount = Number(body.maturity_amount);
    const maturityDate = new Date(body.maturity_date);
    if (!name || name.length > 80 || !mongoose.Types.ObjectId.isValid(walletId) ||
        !Number.isFinite(principal) || principal <= 0 ||
        !Number.isFinite(maturityAmount) || maturityAmount < principal ||
        !Number.isFinite(maturityDate.getTime()) || maturityDate <= new Date()) {
      return NextResponse.json({ message: "Thông tin khoản tiết kiệm không hợp lệ. Ngày đáo hạn phải ở tương lai." }, { status: 400 });
    }
    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const wallet = await Wallet.findOne({ _id: walletId, user_id: ownerId });
    if (!wallet) return NextResponse.json({ message: "Không tìm thấy ví đã chọn" }, { status: 404 });
    const plan = await SavingPlan.create({
      user_id: ownerId, wallet_id: wallet._id, name,
      principal, maturity_amount: maturityAmount, maturity_date: maturityDate
    });
    return NextResponse.json(plan, { status: 201 });
  } catch (error) {
    console.error("POST /api/savings error:", error);
    return NextResponse.json({ message: "Không thể tạo khoản tiết kiệm" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Wallet from "@/models/Wallet";
import mongoose from "mongoose";

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    await dbConnect();
    const wallets = await Wallet.find({ user_id: new mongoose.Types.ObjectId(userId) });
    return NextResponse.json(wallets);
  } catch (error) {
    console.error("GET /api/wallets error:", error);
    return NextResponse.json({ message: "Không thể tải danh sách ví" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const type = body.type;
    const balance = Number(body.balance ?? 0);
    if (!name || name.length > 80 || !["Cash", "Bank", "E-wallet"].includes(type) || !Number.isFinite(balance) || balance < 0) {
      return NextResponse.json({ message: "Thông tin ví không hợp lệ" }, { status: 400 });
    }

    await dbConnect();
    const wallet = await Wallet.create({
      user_id: new mongoose.Types.ObjectId(userId),
      name,
      type,
      balance
    });
    return NextResponse.json(wallet, { status: 201 });
  } catch (error) {
    console.error("POST /api/wallets error:", error);
    return NextResponse.json({ message: "Không thể tạo ví" }, { status: 500 });
  }
}

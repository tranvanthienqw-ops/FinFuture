import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import Wallet from "@/models/Wallet";
import mongoose from "mongoose";

export async function GET(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    await dbConnect();
    const { searchParams } = new URL(req.url);
    const walletId = searchParams.get("wallet_id");
    const query: Record<string, unknown> = { user_id: new mongoose.Types.ObjectId(userId) };

    if (walletId) {
      if (!mongoose.Types.ObjectId.isValid(walletId)) {
        return NextResponse.json({ message: "wallet_id không hợp lệ" }, { status: 400 });
      }
      query.wallet_id = new mongoose.Types.ObjectId(walletId);
    }

    const transactions = await Transaction.find(query).sort({ date: -1 });
    return NextResponse.json(transactions);
  } catch (error) {
    console.error("GET /api/transactions error:", error);
    return NextResponse.json({ message: "Không thể tải giao dịch" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const body = await req.json();
    const walletId = typeof body.wallet_id === "string" ? body.wallet_id : "";
    const amount = Number(body.amount);
    const type = body.type;
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 500) : "";

    if (!mongoose.Types.ObjectId.isValid(walletId) || !Number.isFinite(amount) || amount <= 0 ||
        !["Income", "Expense"].includes(type) || !category || category.length > 80) {
      return NextResponse.json({ message: "Thông tin giao dịch không hợp lệ" }, { status: 400 });
    }

    await dbConnect();
    const wallet = await Wallet.findOne({
      _id: new mongoose.Types.ObjectId(walletId),
      user_id: new mongoose.Types.ObjectId(userId)
    });
    if (!wallet) return NextResponse.json({ message: "Không tìm thấy ví của tài khoản này" }, { status: 404 });

    const transaction = await Transaction.create({
      user_id: new mongoose.Types.ObjectId(userId),
      wallet_id: new mongoose.Types.ObjectId(walletId),
      category,
      amount,
      type,
      description,
      date: body.date ? new Date(body.date) : new Date()
    });
    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    console.error("POST /api/transactions error:", error);
    if (error instanceof mongoose.Error.ValidationError || error instanceof RangeError) {
      return NextResponse.json({ message: "Dữ liệu giao dịch không hợp lệ" }, { status: 400 });
    }
    return NextResponse.json({ message: "Không thể tạo giao dịch" }, { status: 500 });
  }
}

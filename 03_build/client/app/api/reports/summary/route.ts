import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import mongoose from "mongoose";

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    await dbConnect();

    const summary = await Transaction.aggregate([
      { $match: { user_id: new mongoose.Types.ObjectId(userId), type: "Expense" } },
      { $group: { _id: "$category", total: { $sum: "$amount" }, count: { $sum: 1 } } },
      { $sort: { total: -1 } }
    ]);
    return NextResponse.json(summary);
  } catch (error) {
    console.error("GET /api/reports/summary error:", error);
    return NextResponse.json({ message: "Không thể tải báo cáo" }, { status: 500 });
  }
}

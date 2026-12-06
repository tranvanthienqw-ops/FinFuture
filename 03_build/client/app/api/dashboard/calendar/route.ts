import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import mongoose from "mongoose";

export async function GET(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const month = searchParams.get("month") || "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ message: "Tháng không hợp lệ" }, { status: 400 });
    }
    const rawOffset = Number(searchParams.get("tzOffset") || 0);
    const timezoneOffset = Number.isInteger(rawOffset) && Math.abs(rawOffset) <= 840 ? rawOffset : 0;
    const [year, monthNumber] = month.split("-").map(Number);
    const start = new Date(Date.UTC(year, monthNumber - 1, 1) + timezoneOffset * 60_000);
    const end = new Date(Date.UTC(year, monthNumber, 1) + timezoneOffset * 60_000);

    await dbConnect();
    const transactions = await Transaction.find({
      user_id: new mongoose.Types.ObjectId(userId),
      type: { $in: ["Income", "Expense"] },
      date: { $gte: start, $lt: end }
    })
      .select("_id amount date type category description")
      .sort({ date: 1, _id: 1 })
      .lean();

    return NextResponse.json(transactions, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/dashboard/calendar error:", error);
    return NextResponse.json({ message: "Không thể tải dữ liệu lịch" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import mongoose from "mongoose";

type Range = "week" | "month" | "year" | "all";
function getRange(range: Range, now: Date, timezoneOffset: number) {
  if (range === "all") return null;
  const localNow = new Date(now.getTime() - timezoneOffset * 60_000);
  const year = localNow.getUTCFullYear();
  const month = localNow.getUTCMonth();
  let day = 1;
  if (range === "week") {
    const weekday = localNow.getUTCDay();
    day = localNow.getUTCDate() - ((weekday + 6) % 7);
  }
  const localMidnightAsUtc = Date.UTC(year, range === "year" ? 0 : month, range === "year" ? 1 : day);
  return new Date(localMidnightAsUtc + timezoneOffset * 60_000);
}

export async function GET(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    await dbConnect();
    const { searchParams } = new URL(req.url);
    const requested = searchParams.get("range") || "month";
    if (!["week", "month", "year", "all"].includes(requested)) {
      return NextResponse.json({ message: "Khoảng thời gian không hợp lệ" }, { status: 400 });
    }
    const range = requested as Range;
    const now = new Date();
    const rawOffset = Number(searchParams.get("tzOffset") || 0);
    const timezoneOffset = Number.isInteger(rawOffset) && Math.abs(rawOffset) <= 840 ? rawOffset : 0;
    const start = getRange(range, now, timezoneOffset);
    const match: Record<string, any> = { user_id: new mongoose.Types.ObjectId(userId) };
    match.date = start ? { $gte: start, $lte: now } : { $lte: now };
    const [summary] = await Transaction.aggregate([
      { $match: match },
      { $facet: {
        totals: [{ $group: { _id: "$type", total: { $sum: "$amount" }, count: { $sum: 1 } } }],
        categories: [
          { $match: { type: "Expense" } },
          { $group: { _id: "$category", total: { $sum: "$amount" }, count: { $sum: 1 } } },
          { $sort: { total: -1 } }, { $limit: 12 }
        ],
        recent: [
          { $sort: { date: -1, _id: -1 } }, { $limit: 10 },
          { $project: { _id: 1, amount: 1, date: 1, type: 1, category: 1, description: 1, wallet_id: 1, transfer_to_wallet_id: 1 } }
        ],
        count: [{ $count: "total" }]
      } }
    ]);
    const totals = summary?.totals || [];
    const categories = summary?.categories || [];
    const recent = summary?.recent || [];
    const count = Number(summary?.count?.[0]?.total || 0);
    const byType = new Map(totals.map((item: any) => [item._id, item]));
    const income = byType.get("Income") as any;
    const expense = byType.get("Expense") as any;
    const transfer = byType.get("Transfer") as any;
    const totalIncome = Number(income?.total || 0);
    const totalExpense = Number(expense?.total || 0);
    return NextResponse.json({
      range, start: start?.toISOString() || null, end: now.toISOString(), totalTransactions: count,
      income: { total: totalIncome, count: Number(income?.count || 0) },
      expense: { total: totalExpense, count: Number(expense?.count || 0) },
      transfer: { total: Number(transfer?.total || 0), count: Number(transfer?.count || 0) },
      net: totalIncome - totalExpense,
      savingsRate: totalIncome > 0 ? ((totalIncome - totalExpense) / totalIncome) * 100 : 0,
      expenseByCategory: categories.map((item: any) => ({ category: item._id || "Chưa phân loại", total: Number(item.total || 0), count: Number(item.count || 0) })),
      recentTransactions: recent
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/reports/summary error:", error);
    return NextResponse.json({ message: "Không thể tải báo cáo" }, { status: 500 });
  }
}

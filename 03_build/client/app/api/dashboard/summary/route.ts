import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import mongoose from "mongoose";

type Period = "month" | "3m" | "6m" | "year" | "all";

function localMonthStart(now: Date, timezoneOffset: number, monthDelta: number) {
  const localNow = new Date(now.getTime() - timezoneOffset * 60_000);
  const localStartAsUtc = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth() + monthDelta, 1);
  return new Date(localStartAsUtc + timezoneOffset * 60_000);
}

function timezoneString(timezoneOffset: number) {
  const minutes = -timezoneOffset;
  const sign = minutes >= 0 ? "+" : "-";
  const absolute = Math.abs(minutes);
  return `${sign}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`;
}

export async function GET(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const requestedPeriod = searchParams.get("period") || "month";
    if (![ "month", "3m", "6m", "year", "all" ].includes(requestedPeriod)) {
      return NextResponse.json({ message: "Khoảng thời gian không hợp lệ" }, { status: 400 });
    }
    const rawOffset = Number(searchParams.get("tzOffset") || 0);
    const timezoneOffset = Number.isInteger(rawOffset) && Math.abs(rawOffset) <= 840 ? rawOffset : 0;
    const period = requestedPeriod as Period;

    await dbConnect();
    const now = new Date();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const periodStart = period === "all"
      ? null
      : localMonthStart(now, timezoneOffset, period === "3m" ? -2 : period === "6m" ? -5 : period === "year" ? -new Date(now.getTime() - timezoneOffset * 60_000).getUTCMonth() : 0);
    const chartStart = localMonthStart(now, timezoneOffset, -5);
    const chartEnd = localMonthStart(now, timezoneOffset, 1);
    const quickMonthStart = localMonthStart(now, timezoneOffset, 0);
    const timezone = timezoneString(timezoneOffset);

    const periodMatch = periodStart
      ? [{ $match: { date: { $gte: periodStart, $lte: now } } }]
      : [];
    const [result] = await Transaction.aggregate([
      { $match: { user_id: ownerId } },
      // Match the existing compound index so recent transactions can be read in date order.
      { $sort: { date: -1, _id: -1 } },
      { $facet: {
        periodTotals: [
          ...periodMatch,
          { $group: { _id: "$type", total: { $sum: "$amount" }, count: { $sum: 1 } } }
        ],
        periodCategories: [
          ...periodMatch,
          { $match: { type: "Expense" } },
          { $group: { _id: "$category", total: { $sum: "$amount" } } },
          { $sort: { total: -1 } },
          { $limit: 12 }
        ],
        periodCount: [...periodMatch, { $count: "total" }],
        allTimeCount: [{ $count: "total" }],
        recent: [
          { $limit: 6 },
          { $project: { _id: 1, amount: 1, date: 1, type: 1, category: 1, description: 1, batch_id: 1 } }
        ],
        monthlyFlow: [
          { $match: { date: { $gte: chartStart, $lt: chartEnd }, type: { $in: ["Income", "Expense"] } } },
          { $group: {
            _id: {
              year: { $year: { date: "$date", timezone } },
              month: { $month: { date: "$date", timezone } }
            },
            income: { $sum: { $cond: [{ $eq: ["$type", "Income"] }, "$amount", 0] } },
            expense: { $sum: { $cond: [{ $eq: ["$type", "Expense"] }, "$amount", 0] } }
          } },
          { $sort: { "_id.year": 1, "_id.month": 1 } }
        ],
        assetBaseFlow: [
          { $match: { date: { $lt: chartStart }, type: { $in: ["Income", "Expense"] } } },
          { $group: {
            _id: null,
            total: { $sum: { $cond: [{ $eq: ["$type", "Income"] }, "$amount", { $multiply: ["$amount", -1] }] } }
          } }
        ],
        quickMonthTotals: [
          { $match: { date: { $gte: quickMonthStart }, type: { $in: ["Income", "Expense"] } } },
          { $group: { _id: "$type", total: { $sum: "$amount" } } }
        ]
      } }
    ]);

    const totals = new Map((result?.periodTotals || []).map((item: any) => [item._id, item]));
    const income = totals.get("Income") as any;
    const expense = totals.get("Expense") as any;
    const quickTotals = new Map((result?.quickMonthTotals || []).map((item: any) => [item._id, item.total]));
    return NextResponse.json({
      period,
      periodSummary: {
        income: Number(income?.total || 0),
        expense: Number(expense?.total || 0),
        transactionCount: Number(result?.periodCount?.[0]?.total || 0),
        expenseByCategory: (result?.periodCategories || []).map((item: any) => ({
          category: item._id || "Khác",
          total: Number(item.total || 0)
        }))
      },
      quickMonthTotals: {
        income: Number(quickTotals.get("Income") || 0),
        expense: Number(quickTotals.get("Expense") || 0)
      },
      monthlyFlow: (result?.monthlyFlow || []).map((item: any) => ({
        year: Number(item._id.year),
        month: Number(item._id.month),
        income: Number(item.income || 0),
        expense: Number(item.expense || 0)
      })),
      assetBaseFlow: Number(result?.assetBaseFlow?.[0]?.total || 0),
      allTimeCount: Number(result?.allTimeCount?.[0]?.total || 0),
      recentTransactions: result?.recent || []
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/dashboard/summary error:", error);
    return NextResponse.json({ message: "Không thể tải tổng quan" }, { status: 500 });
  }
}

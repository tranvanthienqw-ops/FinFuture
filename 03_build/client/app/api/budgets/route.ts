import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Budget from "@/models/Budget";
import Category from "@/models/Category";
import Wallet from "@/models/Wallet";
import Transaction from "@/models/Transaction";
import mongoose from "mongoose";

const periods = ["Weekly", "Monthly", "Quarterly", "Yearly"] as const;

function normalizeBudget(budget: any) {
  const month = Number(budget.month || 1);
  const year = Number(budget.year || new Date().getFullYear());
  const startDate = budget.start_date || new Date(year, month - 1, 1);
  const endDate = budget.end_date || new Date(year, month, 0);

  return {
    ...budget,
    _id: budget._id.toString(),
    category_id: budget.category_id?.toString(),
    wallet_id: budget.wallet_id?.toString() || "",
    amount: Number(budget.limit_amount ?? budget.amount ?? 0),
    period: budget.period || "Monthly",
    start_date: startDate,
    end_date: endDate
  };
}

function parseBudgetInput(body: any) {
  const categoryId = typeof body.category_id === "string" ? body.category_id : "";
  const walletId = typeof body.wallet_id === "string" ? body.wallet_id : "";
  const amount = Number(body.amount ?? body.limit_amount);
  const period = periods.includes(body.period) ? body.period : "Monthly";
  const startDate = new Date(body.start_date);
  const endDate = new Date(body.end_date);

  if (!mongoose.Types.ObjectId.isValid(categoryId)) {
    return { error: "Vui lòng chọn danh mục chi tiêu hợp lệ" } as const;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: "Số tiền ngân sách phải lớn hơn 0" } as const;
  }
  if (!body.start_date || !body.end_date ||
      Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) ||
      endDate.getTime() < startDate.getTime()) {
    return { error: "Ngày kết thúc phải bằng hoặc sau ngày bắt đầu" } as const;
  }
  if (walletId && !mongoose.Types.ObjectId.isValid(walletId)) {
    return { error: "Ví được chọn không hợp lệ" } as const;
  }

  return {
    value: {
      categoryId,
      walletId,
      amount,
      period,
      startDate,
      endDate,
      month: startDate.getMonth() + 1,
      year: startDate.getFullYear()
    }
  } as const;
}

async function validateOwnedReferences(userId: string, input: {
  categoryId: string;
  walletId: string;
}) {
  const ownerId = new mongoose.Types.ObjectId(userId);
  const category = await Category.findOne({
    _id: new mongoose.Types.ObjectId(input.categoryId),
    user_id: ownerId,
    type: "Expense"
  });
  if (!category) return "Danh mục chi tiêu không thuộc tài khoản này";

  if (input.walletId) {
    const wallet = await Wallet.findOne({
      _id: new mongoose.Types.ObjectId(input.walletId),
      user_id: ownerId
    });
    if (!wallet) return "Ví không thuộc tài khoản này";
  }
  return null;
}

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const budgets = await Budget.find({ user_id: ownerId })
      .sort({ year: -1, month: -1, createdAt: -1 })
      .lean();
    const categoryIds = [...new Set(budgets.map((budget: any) => String(budget.category_id)))];
    const categories = await Category.find({ user_id: ownerId, _id: { $in: categoryIds } }).select("_id name").lean();
    const categoryNames = new Map(categories.map((category: any) => [String(category._id), category.name]));
    const budgetPipelines: Record<string, any[]> = {};
    const validBudgets = budgets.filter((budget: any) => categoryNames.has(String(budget.category_id)));
    validBudgets.forEach((budget: any, index: number) => {
      const categoryName = categoryNames.get(String(budget.category_id));
      const startDate = budget.start_date || new Date(Number(budget.year || new Date().getFullYear()), Number(budget.month || 1) - 1, 1);
      const endDate = budget.end_date || new Date(Number(budget.year || new Date().getFullYear()), Number(budget.month || 1), 0);
      const endOfDay = new Date(endDate);
      endOfDay.setHours(23, 59, 59, 999);
      const match: Record<string, any> = {
        type: "Expense", category: categoryName,
        date: { $gte: new Date(startDate), $lte: endOfDay }
      };
      if (budget.wallet_id) match.wallet_id = budget.wallet_id;
      budgetPipelines["budget_" + index] = [
        { $match: match },
        { $group: { _id: null, spent: { $sum: "$amount" } } }
      ];
    });
    const [spentByBudget] = validBudgets.length
      ? await Transaction.aggregate([
          { $match: { user_id: ownerId } },
          { $facet: budgetPipelines }
        ])
      : [{}];
    const enriched = budgets.map((budget: any) => {
      const index = validBudgets.findIndex((item: any) => String(item._id) === String(budget._id));
      const result = index >= 0 ? spentByBudget?.["budget_" + index]?.[0] : null;
      return { ...normalizeBudget(budget), spent: Number(result?.spent || 0) };
    });
    return NextResponse.json(enriched, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/budgets error:", error);
    return NextResponse.json({ message: "Không thể tải ngân sách" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const parsed = parseBudgetInput(await req.json());
    if ("error" in parsed) {
      return NextResponse.json({ message: parsed.error }, { status: 400 });
    }

    await dbConnect();
    const ownershipError = await validateOwnedReferences(userId, parsed.value);
    if (ownershipError) return NextResponse.json({ message: ownershipError }, { status: 403 });

    const budget = await Budget.create({
      user_id: new mongoose.Types.ObjectId(userId),
      category_id: new mongoose.Types.ObjectId(parsed.value.categoryId),
      ...(parsed.value.walletId ? { wallet_id: new mongoose.Types.ObjectId(parsed.value.walletId) } : {}),
      limit_amount: parsed.value.amount,
      month: parsed.value.month,
      year: parsed.value.year,
      period: parsed.value.period,
      start_date: parsed.value.startDate,
      end_date: parsed.value.endDate
    });

    return NextResponse.json(normalizeBudget(budget.toObject()), { status: 201 });
  } catch (error) {
    console.error("POST /api/budgets error:", error);
    return NextResponse.json({ message: "Không thể tạo ngân sách" }, { status: 500 });
  }
}

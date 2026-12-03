import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Budget from "@/models/Budget";
import Category from "@/models/Category";
import mongoose from "mongoose";

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    await dbConnect();
    const budgets = await Budget.find({ user_id: new mongoose.Types.ObjectId(userId) });
    return NextResponse.json(budgets);
  } catch (error) {
    console.error("GET /api/budgets error:", error);
    return NextResponse.json({ message: "Không thể tải ngân sách" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const body = await req.json();
    const categoryId = typeof body.category_id === "string" ? body.category_id : "";
    const limitAmount = Number(body.limit_amount ?? body.amount);
    const month = Number(body.month ?? (body.start_date ? new Date(body.start_date).getMonth() + 1 : NaN));
    const year = Number(body.year ?? (body.start_date ? new Date(body.start_date).getFullYear() : NaN));

    if (!mongoose.Types.ObjectId.isValid(categoryId) || !Number.isFinite(limitAmount) || limitAmount <= 0 ||
        !Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000) {
      return NextResponse.json({ message: "Thông tin ngân sách không hợp lệ" }, { status: 400 });
    }

    await dbConnect();
    const category = await Category.findOne({
      _id: new mongoose.Types.ObjectId(categoryId),
      user_id: new mongoose.Types.ObjectId(userId)
    });
    if (!category) return NextResponse.json({ message: "Danh mục không thuộc tài khoản này" }, { status: 404 });

    const budget = await Budget.create({
      user_id: new mongoose.Types.ObjectId(userId),
      category_id: new mongoose.Types.ObjectId(categoryId),
      limit_amount: limitAmount,
      month,
      year
    });
    return NextResponse.json(budget, { status: 201 });
  } catch (error) {
    console.error("POST /api/budgets error:", error);
    return NextResponse.json({ message: "Không thể tạo ngân sách" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Budget from "@/models/Budget";
import mongoose from "mongoose";
import { validateBudgetReferences } from "@/lib/budget-validation";

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: "Mã ngân sách không hợp lệ" }, { status: 400 });
    }

    const body = await req.json();
    const categoryId = typeof body.category_id === "string" ? body.category_id : "";
    const walletId = typeof body.wallet_id === "string" ? body.wallet_id : "";
    const amount = Number(body.amount ?? body.limit_amount);
    const periods = ["Weekly", "Monthly", "Quarterly", "Yearly"];
    const period = periods.includes(body.period) ? body.period : "Monthly";
    const startDate = new Date(body.start_date);
    const endDate = new Date(body.end_date);

    if (!mongoose.Types.ObjectId.isValid(categoryId) ||
        (walletId && !mongoose.Types.ObjectId.isValid(walletId)) ||
        !Number.isFinite(amount) || amount <= 0 ||
        !body.start_date || !body.end_date ||
        Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) ||
        endDate.getTime() < startDate.getTime()) {
      return NextResponse.json({ message: "Thông tin ngân sách không hợp lệ" }, { status: 400 });
    }

    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const existing = await Budget.findOne({ _id: new mongoose.Types.ObjectId(id), user_id: ownerId });
    if (!existing) return NextResponse.json({ message: "Không tìm thấy ngân sách" }, { status: 404 });

    const ownershipError = await validateBudgetReferences(userId, categoryId, walletId);
    if (ownershipError) return NextResponse.json({ message: ownershipError }, { status: 403 });

    existing.category_id = new mongoose.Types.ObjectId(categoryId);
    existing.wallet_id = walletId ? new mongoose.Types.ObjectId(walletId) : null;
    existing.limit_amount = amount;
    existing.month = startDate.getMonth() + 1;
    existing.year = startDate.getFullYear();
    existing.period = period as any;
    existing.start_date = startDate;
    existing.end_date = endDate;
    await existing.save();

    return NextResponse.json({
      ...existing.toObject(),
      _id: existing._id.toString(),
      category_id: existing.category_id.toString(),
      wallet_id: existing.wallet_id?.toString() || "",
      amount: existing.limit_amount
    });
  } catch (error) {
    console.error("PUT /api/budgets/[id] error:", error);
    return NextResponse.json({ message: "Không thể cập nhật ngân sách" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: "Mã ngân sách không hợp lệ" }, { status: 400 });
    }

    await dbConnect();
    const deleted = await Budget.findOneAndDelete({
      _id: new mongoose.Types.ObjectId(id),
      user_id: new mongoose.Types.ObjectId(userId)
    });

    if (!deleted) return NextResponse.json({ message: "Không tìm thấy ngân sách" }, { status: 404 });
    return NextResponse.json({ message: "Đã xóa ngân sách" });
  } catch (error) {
    console.error("DELETE /api/budgets/[id] error:", error);
    return NextResponse.json({ message: "Không thể xóa ngân sách" }, { status: 500 });
  }
}

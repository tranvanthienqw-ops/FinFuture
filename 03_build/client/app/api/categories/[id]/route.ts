import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Category from "@/models/Category";
import Transaction from "@/models/Transaction";
import Budget from "@/models/Budget";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ message: "ID danh mục không hợp lệ" }, { status: 400 });
    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const category = await Category.findOne({ _id: new mongoose.Types.ObjectId(id), user_id: ownerId });
    if (!category) return NextResponse.json({ message: "Không tìm thấy danh mục" }, { status: 404 });
    const [transactions, budgets] = await Promise.all([
      Transaction.countDocuments({ user_id: ownerId, category: category.name }),
      Budget.countDocuments({ user_id: ownerId, category_id: id })
    ]);
    if (transactions || budgets) return NextResponse.json({ message: "Danh mục đang được giao dịch hoặc ngân sách sử dụng. Hãy chuyển dữ liệu liên quan trước khi xoá." }, { status: 409 });
    await Category.deleteOne({ _id: category._id, user_id: ownerId });
    return NextResponse.json({ success: true, id });
  } catch (error) {
    console.error("DELETE /api/categories/[id] error:", error);
    return NextResponse.json({ message: "Không thể xoá danh mục" }, { status: 500 });
  }
}

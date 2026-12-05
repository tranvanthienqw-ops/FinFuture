import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import SavingPlan from "@/models/SavingPlan";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ message: "ID không hợp lệ" }, { status: 400 });
    await dbConnect();
    const result = await SavingPlan.deleteOne({ _id: new mongoose.Types.ObjectId(id), user_id: new mongoose.Types.ObjectId(userId) });
    if (!result.deletedCount) return NextResponse.json({ message: "Không tìm thấy khoản tiết kiệm" }, { status: 404 });
    return NextResponse.json({ success: true, id });
  } catch (error) {
    console.error("DELETE /api/savings/[id] error:", error);
    return NextResponse.json({ message: "Không thể xoá khoản tiết kiệm" }, { status: 500 });
  }
}

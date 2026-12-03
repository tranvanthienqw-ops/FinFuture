import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Category from "@/models/Category";
import mongoose from "mongoose";

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    await dbConnect();
    const categories = await Category.find({ user_id: new mongoose.Types.ObjectId(userId) });
    return NextResponse.json(categories);
  } catch (error) {
    console.error("GET /api/categories error:", error);
    return NextResponse.json({ message: "Không thể tải danh mục" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const type = body.type;
    if (!name || name.length > 80 || !["Income", "Expense"].includes(type)) {
      return NextResponse.json({ message: "Thông tin danh mục không hợp lệ" }, { status: 400 });
    }

    await dbConnect();
    const category = await Category.create({
      user_id: new mongoose.Types.ObjectId(userId),
      name,
      type,
      icon: typeof body.icon === "string" ? body.icon.slice(0, 12) : "📦",
      color: typeof body.color === "string" ? body.color : "#6366f1"
    });
    return NextResponse.json(category, { status: 201 });
  } catch (error) {
    console.error("POST /api/categories error:", error);
    return NextResponse.json({ message: "Không thể tạo danh mục" }, { status: 500 });
  }
}

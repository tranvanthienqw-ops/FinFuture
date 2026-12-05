import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
    await dbConnect();
    const user = await User.findById(userId).select("advanced_features_enabled").lean() as any;
    return NextResponse.json({ advancedFeatures: user?.advanced_features_enabled === true });
  } catch (error) {
    console.error("GET /api/user/preferences:", error);
    return NextResponse.json({ message: "Không thể tải tùy chọn." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
    const body = await req.json();
    if (typeof body.advancedFeatures !== "boolean") {
      return NextResponse.json({ message: "Giá trị tính năng nâng cao không hợp lệ." }, { status: 400 });
    }
    await dbConnect();
    await User.updateOne({ _id: userId }, { $set: { advanced_features_enabled: body.advancedFeatures } });
    return NextResponse.json({ success: true, advancedFeatures: body.advancedFeatures });
  } catch (error) {
    console.error("PUT /api/user/preferences:", error);
    return NextResponse.json({ message: "Không thể lưu tùy chọn." }, { status: 500 });
  }
}

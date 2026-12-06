import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import User from "@/models/User";

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    }

    await dbConnect();
    const user = await User.findById(userId).select("_id username email currency_preference advanced_features_enabled").lean();
    if (!user) {
      return NextResponse.json({ message: "Tài khoản không còn tồn tại" }, { status: 401 });
    }

    return NextResponse.json({
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        currency_preference: user.currency_preference,
        advancedFeatures: user.advanced_features_enabled === true
      }
    });
  } catch (error) {
    console.error("GET /api/auth/me error:", error);
    return NextResponse.json({ message: "Không thể kiểm tra phiên đăng nhập" }, { status: 500 });
  }
}

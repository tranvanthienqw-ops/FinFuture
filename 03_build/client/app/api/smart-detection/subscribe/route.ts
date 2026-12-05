import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
  const body = await req.json();
  const subscription = body?.subscription;
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    return NextResponse.json({ message: "Thông tin đăng ký thông báo không hợp lệ." }, { status: 400 });
  }
  await dbConnect();
  const user = await User.findById(userId).select("smart_detection_enabled");
  if (!user?.smart_detection_enabled) return NextResponse.json({ message: "Bạn cần bật nhận diện thông minh trước." }, { status: 403 });
  await User.updateOne({ _id: userId }, { $set: { web_push_subscription: subscription } });
  return NextResponse.json({ success: true });
}

export async function DELETE() {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
  await dbConnect();
  await User.updateOne({ _id: userId }, { $set: { web_push_subscription: null } });
  return NextResponse.json({ success: true });
}

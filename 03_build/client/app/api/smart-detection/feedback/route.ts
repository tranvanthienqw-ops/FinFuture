import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
  const body = await req.json();
  if (body.answer !== "yes" && body.answer !== "no") return NextResponse.json({ message: "Phản hồi không hợp lệ." }, { status: 400 });
  await dbConnect();
  await User.updateOne({ _id: userId }, { $set: { last_smart_detection_at: new Date() } });
  return NextResponse.json({ success: true });
}

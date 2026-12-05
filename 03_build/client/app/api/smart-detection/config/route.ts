import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";
import { getVapidPublicKey } from "@/lib/web-push";

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
  await dbConnect();
  const user = await User.findById(userId).select("smart_detection_enabled location_consent_at web_push_subscription").lean() as any;
  return NextResponse.json({
    enabled: user?.smart_detection_enabled === true,
    locationConsentAt: user?.location_consent_at || null,
    pushConfigured: Boolean(getVapidPublicKey()),
    pushEnabled: Boolean(user?.web_push_subscription),
    vapidPublicKey: getVapidPublicKey()
  });
}

export async function PUT(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
  const body = await req.json();
  if (typeof body.enabled !== "boolean") return NextResponse.json({ message: "Thiết lập không hợp lệ." }, { status: 400 });
  await dbConnect();
  await User.updateOne({ _id: userId }, { $set: {
    smart_detection_enabled: body.enabled,
    location_consent_at: body.enabled ? new Date() : null,
    ...(body.enabled ? {} : { coarse_location: [], last_smart_detection_at: null, web_push_subscription: null })
  }});
  return NextResponse.json({ success: true, enabled: body.enabled });
}

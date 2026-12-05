import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { getAuthenticatedUserId } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";
import Transaction from "@/models/Transaction";
import { sendWebPush } from "@/lib/web-push";

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
  try {
    const body = await req.json();
    const lat = Number(body.lat);
    const lon = Number(body.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return NextResponse.json({ message: "Tọa độ không hợp lệ." }, { status: 400 });
    }

    // Keep only a coarse ~1 km cell. Exact coordinates are never persisted.
    const coarseLat = Math.round(lat * 100) / 100;
    const coarseLon = Math.round(lon * 100) / 100;
    await dbConnect();
    const user = await User.findById(userId).select("smart_detection_enabled coarse_location last_smart_detection_at web_push_subscription");
    if (!user?.smart_detection_enabled) return NextResponse.json({ ignored: true, reason: "consent_disabled" });

    const now = new Date();
    const cells = Array.isArray(user.coarse_location) ? user.coarse_location as any[] : [];
    const key = (v: any) => `${Number(v.lat).toFixed(2)}:${Number(v.lon).toFixed(2)}`;
    const cellKey = `${coarseLat.toFixed(2)}:${coarseLon.toFixed(2)}`;
    const existing = cells.find((v: any) => key(v) === cellKey);
    if (existing) { existing.visits = Math.min(30, Number(existing.visits || 1) + 1); existing.seenAt = now; }
    else cells.push({ lat: coarseLat, lon: coarseLon, seenAt: now, visits: 1 });
    const recentCells = cells.sort((a: any, b: any) => new Date(b.seenAt).getTime() - new Date(a.seenAt).getTime()).slice(0, 30);
    user.coarse_location = recentCells;

    const ownerId = new mongoose.Types.ObjectId(userId);
    const since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const recentExpenses = await Transaction.find({ user_id: ownerId, type: "Expense", date: { $gte: since, $lte: now } }).select("date").lean();
    const hour = now.getHours();
    const weekday = now.getDay();
    const sameHour = recentExpenses.filter((tx: any) => new Date(tx.date).getHours() === hour).length;
    const sameWeekday = recentExpenses.filter((tx: any) => new Date(tx.date).getDay() === weekday).length;
    const repeatedVisit = Number(existing?.visits || 1);
    // Heuristic score, not a calibrated probability and not proof of a purchase.
    const score = Math.min(95, 12 + Math.min(35, sameHour * 7) + Math.min(25, sameWeekday * 3) + Math.min(23, Math.max(0, repeatedVisit - 1) * 5));
    const lastPrompt = user.last_smart_detection_at ? new Date(user.last_smart_detection_at).getTime() : 0;
    const cooldownPassed = now.getTime() - lastPrompt >= 4 * 60 * 60 * 1000;
    const shouldPrompt = score >= 80 && cooldownPassed && Boolean(user.web_push_subscription);

    if (shouldPrompt) {
      try {
        await sendWebPush(user.web_push_subscription as any, {
          title: "FinFuture · Kiểm tra giao dịch",
          body: `FinFuture phát hiện tín hiệu chi tiêu ${score}/100. Bạn vừa tiêu dùng phải không? Chạm để xác nhận.`,
          tag: "finfuture-smart-detection",
          url: "/smart-detection"
        });
        user.last_smart_detection_at = now;
      } catch (pushError: any) {
        if (pushError?.statusCode === 404 || pushError?.statusCode === 410) user.web_push_subscription = null;
        console.error("Smart detection push failed:", pushError);
      }
    }
    await user.save();
    return NextResponse.json({ received: true, score, prompted: shouldPrompt });
  } catch (error) {
    console.error("POST /api/smart-detection/location:", error);
    return NextResponse.json({ message: "Không thể xử lý tín hiệu vị trí." }, { status: 500 });
  }
}

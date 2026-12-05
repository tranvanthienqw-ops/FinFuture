import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import { getStoredAiKey } from "@/lib/ai-key-vault";
import User from "@/models/User";
import Transaction from "@/models/Transaction";

export const runtime = "nodejs";
export const maxDuration = 20;

function partsInVietnamTime(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", weekday: "short", hourCycle: "h23"
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { year: Number(get("year")), month: Number(get("month")), day: Number(get("day")), hour: Number(get("hour")), weekday: weekdayMap[get("weekday")] ?? 0 };
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Vui lòng đăng nhập." }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const visibleSeconds = Math.max(0, Math.min(3600, Number(body.visibleSeconds) || 0));
    if (visibleSeconds < 8) return NextResponse.json({ ignored: true, reason: "session_too_short" });

    await dbConnect();
    const userState = await User.findById(userId).select("last_smart_detection_at").lean() as any;
    const lastPrompt = userState?.last_smart_detection_at ? new Date(userState.last_smart_detection_at).getTime() : 0;
    const now = new Date();
    if (now.getTime() - lastPrompt < 4 * 60 * 60 * 1000) {
      return NextResponse.json({ prompted: false, reason: "cooldown" });
    }

    const groqKey = await getStoredAiKey(userId, "groq");
    if (!groqKey) return NextResponse.json({ prompted: false, reason: "groq_key_missing", message: "Hãy lưu Groq API Key trong Cấu hình AI để bật dự đoán." });

    const ownerId = new mongoose.Types.ObjectId(userId);
    const since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const expenses = await Transaction.find({
      user_id: ownerId, type: "Expense", date: { $gte: since, $lt: now }
    }).select("date amount category").lean();

    const current = partsInVietnamTime(now);
    const matches = (expenses as any[]).filter((tx) => {
      const p = partsInVietnamTime(new Date(tx.date));
      const hourDistance = Math.min(Math.abs(p.hour - current.hour), 24 - Math.abs(p.hour - current.hour));
      return hourDistance <= 1;
    });
    const distinctDays = new Set(matches.map((tx) => {
      const p = partsInVietnamTime(new Date(tx.date));
      return [p.year, p.month, p.day].join("-");
    }));
    const sameWeekday = matches.filter((tx) => partsInVietnamTime(new Date(tx.date)).weekday === current.weekday);
    const sameWeekdayDays = new Set(sameWeekday.map((tx) => {
      const p = partsInVietnamTime(new Date(tx.date));
      return [p.year, p.month, p.day].join("-");
    }));
    const recentMatches = matches.filter((tx) => now.getTime() - new Date(tx.date).getTime() <= 30 * 24 * 60 * 60 * 1000);
    const patternScore = Math.min(92,
      18 + Math.min(42, distinctDays.size * 9) +
      Math.min(22, sameWeekdayDays.size * 7) +
      Math.min(10, recentMatches.length * 2)
    );

    // Require repeated history before asking; one past purchase is not enough evidence.
    if (distinctDays.size < 3 || patternScore < 55) {
      return NextResponse.json({ prompted: false, reason: "insufficient_pattern", score: patternScore });
    }

    const categoryCounts = new Map<string, number>();
    const amounts: number[] = [];
    for (const tx of matches as any[]) {
      const category = String(tx.category || "Khác").slice(0, 60);
      categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
      const amount = Number(tx.amount);
      if (Number.isFinite(amount) && amount > 0) amounts.push(amount);
    }
    const likelyCategory = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "Chi tiêu";
    const averageAmount = amounts.length ? Math.round(amounts.reduce((a, b) => a + b, 0) / amounts.length) : 0;

    const prompt = [
      "Bạn là FinFuture, trợ lý tài chính cá nhân. Chỉ trả về JSON hợp lệ, không markdown.",
      "Dựa trên thống kê tổng hợp, viết lời nhắc ngắn bằng tiếng Việt. Không khẳng định người dùng chắc chắn đã mua hàng.",
      "Schema: {\"title\":\"...\",\"message\":\"...\",\"category\":\"...\"}.",
      "Thống kê: " + JSON.stringify({
        timezone: "Asia/Ho_Chi_Minh",
        currentHour: current.hour,
        currentWeekday: current.weekday,
        historicalExpenseDaysInNearbyHour: distinctDays.size,
        sameWeekdayExpenseDays: sameWeekdayDays.size,
        likelyCategory,
        averageHistoricalAmountVnd: averageAmount,
        currentFinFutureSessionSeconds: visibleSeconds
      })
    ].join("\n");

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + groqKey },
      body: JSON.stringify({
        model: "openai/gpt-oss-20b",
        messages: [
          { role: "system", content: "Return only valid JSON. Be cautious and never state a prediction as a confirmed transaction." },
          { role: "user", content: prompt }
        ],
        temperature: 0.2,
        max_completion_tokens: 180,
        reasoning_effort: "low",
        response_format: { type: "json_object" }
      }),
      signal: AbortSignal.timeout(9000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const code = response.status;
      if (code === 401 || code === 403) return NextResponse.json({ prompted: false, reason: "groq_auth_error", message: "Groq API Key không hợp lệ. Kiểm tra lại trong Cấu hình AI." }, { status: 400 });
      if (code === 429) return NextResponse.json({ prompted: false, reason: "groq_rate_limit", message: "Groq đang giới hạn lượt gọi. FinFuture sẽ thử lại ở phiên sau." }, { status: 200 });
      return NextResponse.json({ prompted: false, reason: "groq_unavailable", message: "Groq hiện chưa phản hồi. FinFuture sẽ thử lại sau." }, { status: 200 });
    }

    const raw = payload?.choices?.[0]?.message?.content?.trim() || "";
    let ai: any = {};
    try { ai = JSON.parse(raw.replace(/^\u0060\u0060\u0060(?:json)?\s*/i, "").replace(/\s*\u0060\u0060\u0060$/, "")); } catch { ai = {}; }
    const title = typeof ai.title === "string" ? ai.title.slice(0, 80) : "FinFuture · Kiểm tra chi tiêu";
    const message = typeof ai.message === "string" ? ai.message.slice(0, 220) : "Theo thói quen trước đây, có thể bạn vừa phát sinh một khoản chi. Bạn có muốn ghi nhận không?";
    const category = typeof ai.category === "string" ? ai.category.slice(0, 60) : likelyCategory;

    await User.updateOne({ _id: userId }, { $set: { last_smart_detection_at: now } });
    return NextResponse.json({
      prompted: true,
      score: patternScore,
      prediction: { title, message, category, averageAmount }
    });
  } catch (error) {
    console.error("POST /api/smart-detection/activity:", error);
    return NextResponse.json({ message: error instanceof Error && error.name === "TimeoutError" ? "Groq phản hồi quá lâu." : "Không thể phân tích hoạt động FinFuture." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { deleteStoredAiKey, saveStoredAiKey } from "@/lib/ai-key-vault";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";

export const runtime = "nodejs";

const ALLOWED_MODELS = new Set([
  "auto", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite",
  "openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"
]);

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
    await dbConnect();
    const user = await User.findById(userId).select("ai_keys ai_provider ai_model ai_auto_fallback ai_auto_apply_transactions").lean() as any;
    return NextResponse.json({
      provider: user?.ai_provider === "groq" ? "groq" : "gemini",
      model: ALLOWED_MODELS.has(user?.ai_model) ? user.ai_model : "auto",
      autoFallback: user?.ai_auto_fallback !== false,
      autoApplyTransactions: user?.ai_auto_apply_transactions === true,
      hasGeminiKey: Boolean(user?.ai_keys?.gemini),
      hasGroqKey: Boolean(user?.ai_keys?.groq)
    });
  } catch (error) {
    console.error("GET /api/user/ai-settings:", error);
    return NextResponse.json({ message: "Không thể tải cấu hình AI." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
    const body = await req.json();
    const updates: Record<string, unknown> = {};
    if (body.provider !== undefined) {
      const provider = body.provider === "groq" ? "groq" : body.provider === "gemini" ? "gemini" : null;
      if (!provider) return NextResponse.json({ message: "Nhà cung cấp AI không hợp lệ." }, { status: 400 });
      updates.ai_provider = provider;
    }
    if (body.model !== undefined) {
      if (typeof body.model !== "string" || !ALLOWED_MODELS.has(body.model)) return NextResponse.json({ message: "Model AI không hợp lệ." }, { status: 400 });
      updates.ai_model = body.model;
    }
    if (body.autoFallback !== undefined) {
      if (typeof body.autoFallback !== "boolean") return NextResponse.json({ message: "Cấu hình tự động chuyển model không hợp lệ." }, { status: 400 });
      updates.ai_auto_fallback = body.autoFallback;
    }
    if (body.autoApplyTransactions !== undefined) {
      if (typeof body.autoApplyTransactions !== "boolean") return NextResponse.json({ message: "Cấu hình tự động áp dụng giao dịch không hợp lệ." }, { status: 400 });
      updates.ai_auto_apply_transactions = body.autoApplyTransactions;
    }
    if (body.apiKey !== undefined) {
      const provider = body.provider === "groq" ? "groq" : body.provider === "gemini" ? "gemini" : null;
      const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      if (!provider) return NextResponse.json({ message: "Hãy chọn nhà cung cấp cho API Key." }, { status: 400 });
      if (!apiKey || apiKey.length > 300) return NextResponse.json({ message: "API Key không hợp lệ." }, { status: 400 });
      await saveStoredAiKey(userId, provider, apiKey);
      updates.ai_provider = provider;
    }
    if (Object.keys(updates).length) {
      await dbConnect();
      await User.updateOne({ _id: userId }, { $set: updates });
    }
    return NextResponse.json({ success: true, message: "Đã lưu cấu hình AI vào tài khoản." });
  } catch (error) {
    console.error("PUT /api/user/ai-settings:", error);
    return NextResponse.json({ message: "Không thể lưu cấu hình AI. Hãy kiểm tra cấu hình máy chủ." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const provider = body.provider === "groq" ? "groq" : body.provider === "gemini" ? "gemini" : null;
    if (!provider) return NextResponse.json({ message: "Nhà cung cấp AI không hợp lệ." }, { status: 400 });
    await deleteStoredAiKey(userId, provider);
    return NextResponse.json({ success: true, provider });
  } catch (error) {
    console.error("DELETE /api/user/ai-settings:", error);
    return NextResponse.json({ message: "Không thể xóa API Key." }, { status: 500 });
  }
}

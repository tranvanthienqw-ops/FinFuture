import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { getStoredAiKey } from "@/lib/ai-key-vault";

export const runtime = "nodejs";
export const maxDuration = 30;

type Profile = {
  totalAssets: number; monthlyIncome: number; monthlyExpenses: number;
  reserveMonths: number; reserveAmount: number; upcomingExpenses: number;
  investableAmount: number; termMonths: number; selectedBank: string;
  annualRate: number; estimatedInterest: number;
};

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });

    const body = await req.json();
    const provider = body.provider === "groq" ? "groq" : "gemini";
    const apiKey = await getStoredAiKey(userId, provider);
    const profile = body.profile as Profile | undefined;
    if (!apiKey || apiKey.length > 300) {
      return NextResponse.json({ message: provider === "groq" ? "Vui lòng nhập Groq API Key hợp lệ." : "Vui lòng nhập Gemini API Key hợp lệ." }, { status: 400 });
    }

    const numericFields: (keyof Profile)[] = ["totalAssets", "monthlyIncome", "monthlyExpenses", "reserveMonths", "reserveAmount", "upcomingExpenses", "investableAmount", "termMonths", "annualRate", "estimatedInterest"];
    if (!profile || numericFields.some((field) => typeof profile[field] !== "number" || !Number.isFinite(profile[field]) || profile[field] < 0) || typeof profile.selectedBank !== "string") {
      return NextResponse.json({ message: "Dữ liệu mô phỏng không hợp lệ." }, { status: 400 });
    }

    const safeProfile = {
      totalAssets: Math.round(profile.totalAssets), monthlyIncome: Math.round(profile.monthlyIncome),
      monthlyExpenses: Math.round(profile.monthlyExpenses), reserveMonths: profile.reserveMonths,
      reserveAmount: Math.round(profile.reserveAmount), upcomingExpenses: Math.round(profile.upcomingExpenses),
      investableAmount: Math.round(profile.investableAmount), termMonths: profile.termMonths,
      selectedBank: profile.selectedBank.slice(0, 80), annualRate: profile.annualRate,
      estimatedInterest: Math.round(profile.estimatedInterest)
    };

    const prompt = `Bạn là trợ lý giáo dục tài chính cá nhân bằng tiếng Việt. Giải thích kế hoạch mô phỏng tiết kiệm một cách dễ hiểu, thận trọng.
DỮ LIỆU TỔNG HỢP (không có số tài khoản hay thông tin định danh):
${JSON.stringify(safeProfile)}
Yêu cầu:
- Chỉ nhận xét phần tiền dự phòng, chi phí sắp tới và phần tiền có thể cân nhắc gửi tiết kiệm.
- Không tự thay đổi các con số; số tiền và lãi đã được hệ thống tính theo công thức minh bạch.
- Đề cập rủi ro mất thanh khoản nếu rút trước hạn, cần kiểm tra điều kiện, số tiền tối thiểu và lãi suất thực tế trên app/website ngân hàng.
- Nếu dữ liệu chi tiêu thấp hoặc thiếu, nói rõ cần cập nhật thêm thay vì kết luận quá chắc chắn.
- Không gợi ý cổ phiếu, crypto, đòn bẩy, vay tiền để đầu tư hoặc cam kết lợi nhuận.
- Trình bày 3 mục ngắn: "Nhận xét", "Điều cần cân nhắc", "Bước tiếp theo".
- Đây là mô phỏng tham khảo, không phải tư vấn đầu tư cá nhân hoá được cấp phép.`;

    if (provider === "groq") {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: "openai/gpt-oss-120b",
          messages: [{ role: "user", content: prompt }],
          temperature: 0.25,
          max_completion_tokens: 700,
          reasoning_effort: "low"
        }),
        signal: AbortSignal.timeout(20000)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = response.status;
        const detail = payload?.error?.message;
        const message = code === 401 ? "Groq API Key không hợp lệ. Hãy kiểm tra lại key trong Groq Console."
          : code === 429 ? "Groq đang giới hạn lượt gọi miễn phí. Hãy đợi rồi thử lại."
          : detail || "Groq hiện không thể xử lý yêu cầu.";
        return NextResponse.json({ message, providerStatus: code }, { status: code >= 400 && code < 500 ? code : 502 });
      }
      const advice = payload?.choices?.[0]?.message?.content?.trim();
      if (!advice) return NextResponse.json({ message: "Groq không trả về nội dung tư vấn." }, { status: 502 });
      return NextResponse.json({ advice, model: "openai/gpt-oss-120b", provider: "Groq" });
    }

    const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
    let lastCode = 503;
    let lastMessage = "";
    for (const [index, model] of models.entries()) {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, 350));
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.25, maxOutputTokens: 500 } }),
        signal: AbortSignal.timeout(12000)
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok) {
        const advice = payload?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || "").join("").trim();
        if (!advice) return NextResponse.json({ message: "Gemini không trả về nội dung tư vấn." }, { status: 502 });
        return NextResponse.json({ advice, model, provider: "Google Gemini" });
      }
      lastCode = Number(payload?.error?.code || response.status);
      lastMessage = typeof payload?.error?.message === "string" ? payload.error.message : "";
      console.error("Gemini investment advice attempt failed:", { model, httpStatus: lastCode, message: lastMessage });
      if (lastCode !== 503 && lastCode !== 404) break;
    }
    let message = "Gemini hiện chưa thể tạo nhận xét. Kế hoạch mô phỏng và phép tính vẫn dùng được.";
    if (lastCode === 401 || lastCode === 403) message = "Gemini không cấp quyền cho API Key này. Kiểm tra API Key và quyền Gemini API.";
    else if (lastCode === 429) message = "Gemini đang giới hạn lượt gọi hoặc hết quota.";
    else if (lastCode === 503) message = "Các model Gemini dự phòng đều đang quá tải. Bạn có thể chọn Groq GPT-OSS 120B.";
    else if (lastCode === 404) message = "Các model Gemini hiện không khả dụng với API Key này.";
    else if (lastCode === 400) message = `Gemini từ chối yêu cầu: ${lastMessage || "Dữ liệu không hợp lệ."}`;
    return NextResponse.json({ message, providerStatus: lastCode }, { status: lastCode >= 400 && lastCode < 500 ? lastCode : 502 });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") return NextResponse.json({ message: "AI phản hồi quá lâu. Hãy thử lại sau." }, { status: 504 });
    console.error("POST /api/ai/investment-advice error:", error);
    return NextResponse.json({ message: "Không thể tạo nhận xét AI lúc này." }, { status: 500 });
  }
}

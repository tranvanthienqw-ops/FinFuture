import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { getStoredAiKey } from "@/lib/ai-key-vault";

export const runtime = "nodejs";
export const maxDuration = 30;

type CategoryInput = { name: string; type: "Income" | "Expense" };

function normalizeCategory(value: string) {
  return Array.from(value.normalize("NFD"))
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code < 768 || code > 879;
    })
    .join("")
    .replaceAll(String.fromCharCode(273), "d")
    .replaceAll(String.fromCharCode(272), "D")
    .toLocaleLowerCase("vi")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;
}

function extractResponseText(provider: "groq" | "gemini", payload: any): string {
  if (provider === "groq") return payload?.choices?.[0]?.message?.content?.trim() || "";
  return payload?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || "").join("").trim() || "";
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập." }, { status: 401 });

    const body = await req.json();
    const provider: "groq" | "gemini" = body.provider === "groq" ? "groq" : "gemini";
    const providerName = provider === "groq" ? "Groq" : "Gemini";
    const apiKey = await getStoredAiKey(userId, provider);
    const input = typeof body.input === "string" ? body.input.trim() : "";
    const mode = body.mode === "test" ? "test" : "parse";

    if (!apiKey || apiKey.length > 300) {
      return NextResponse.json({ message: "Vui lòng kiểm tra API Key " + providerName + "." }, { status: 400 });
    }
    if (mode === "parse" && (!input || input.length > 1200)) {
      return NextResponse.json({ message: "Nội dung giao dịch phải có từ 1 đến 1.200 ký tự." }, { status: 400 });
    }

    const categories: CategoryInput[] = Array.isArray(body.categories)
      ? body.categories
          .filter((item: any) => item && typeof item.name === "string" && ["Income", "Expense"].includes(item.type))
          .slice(0, 100)
          .map((item: any) => ({ name: item.name.slice(0, 50), type: item.type }))
      : [];

    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
    const prompt = mode === "test"
      ? 'Return exactly this JSON and nothing else: {"ok":true,"message":"AI connection successful"}'
      : [
          "Bạn là bộ máy nhập liệu tài chính FinFuture. Hãy đọc câu tiếng Việt và tách tất cả sự kiện thu/chi độc lập thành các giao dịch riêng.",
          "",
          "CHỈ trả về JSON hợp lệ, không markdown, theo đúng cấu trúc:",
          '{"transactions":[{"amount":20000,"type":"Expense","date":"YYYY-MM-DD","category":"tên danh mục chính xác","description":"mua quạt"}],"unparsed":[]}',
          "",
          "QUY TẮC BẮT BUỘC:",
          "1. Tách từng hành động tài chính thành MỘT giao dịch. Các từ nối như 'và', 'sau đó', 'rồi', 'tiếp theo', 'thêm' thường báo hiệu giao dịch tiếp theo. Không gộp nhiều khoản thành một.",
          "2. Đọc ví dụ: 'hôm qua mua quạt 20k và nhận được 100k sau đó cho lại mẹ 10k' phải tạo đúng 3 giao dịch: Expense 20000 mô tả mua quạt; Income 100000 mô tả nhận tiền; Expense 10000 mô tả cho mẹ tiền. Cả 3 cùng ngày hôm qua.",
          "3. Mỗi giao dịch có amount là số nguyên VND. 20k=20000; 65 nghìn=65000; 1tr=1000000; 1,5 triệu=1500000; 2 triệu rưỡi=2500000; 2 củ=2000000. Không tự ước lượng.",
          "4. Phân loại theo ý nghĩa: nhận/được trả tiền/bán/thu lãi/được hoàn tiền là Income; mua/ăn/uống/trả tiền/cho tiền/đóng phí là Expense. 'được hoàn tiền' là Income, nhưng 'hoàn tiền cho khách' là Expense.",
          "5. Ngày tính theo múi giờ Việt Nam. Hôm nay là " + today + ". Tính chính xác hôm qua/ngày mai/thứ/ngày cụ thể. Nếu ngày được nêu một lần rồi các hành động sau nối tiếp trong cùng câu, kế thừa ngày đó. Nếu không nói ngày, dùng hôm nay.",
          "6. Chỉ dùng danh mục đúng loại trong danh sách được cung cấp, phải trả đúng nguyên văn tên. Chọn cụ thể nhất theo ý nghĩa: đồ gia dụng/quạt → Mua sắm hoặc danh mục phù hợp; ăn uống → Ăn uống; taxi/xe buýt → Đi lại; xăng → Xăng xe; lương → Lương; cho/người thân hỗ trợ → Gia đình hoặc Quà tặng; nhận quà → Quà tặng.",
          "7. Không tự tạo danh mục. Nếu danh mục phù hợp nhất không rõ, chọn 'Khác' cùng loại nếu có; nếu không, chọn danh mục cùng loại phù hợp nhất.",
          "8. Nếu một hành động không có số tiền rõ ràng hoặc không xác định được là thu/chi, KHÔNG tạo giao dịch đó. Đưa một mô tả ngắn của phần chưa xử lý vào mảng unparsed. Không bỏ qua âm thầm.",
          "9. description ngắn, giữ lại đối tượng/hoạt động hữu ích. Mỗi giao dịch chỉ có amount, type, date, category, description.",
          "10. Tối đa 20 giao dịch trong một lần. Không tạo giao dịch giả để đủ số lượng. Không lưu dữ liệu; chỉ trả kết quả phân tích.",
          "",
          "DANH MỤC ĐƯỢC PHÉP: " + JSON.stringify(categories),
          "CÂU NGƯỜI DÙNG: " + input
        ].join("\n");

    let responseText = "";
    let usedModel = "";

    if (provider === "groq") {
      usedModel = "openai/gpt-oss-20b";
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
        body: JSON.stringify({
          model: usedModel,
          messages: [
            { role: "system", content: "Return only valid JSON. Split every distinct financial event into its own transaction. Never invent missing amounts." },
            { role: "user", content: prompt }
          ],
          temperature: 0.1,
          max_completion_tokens: mode === "test" ? 80 : 1200,
          reasoning_effort: "low",
          response_format: { type: "json_object" }
        }),
        signal: AbortSignal.timeout(9000)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = response.status;
        let message = typeof payload?.error?.message === "string" ? payload.error.message : "Groq không thể xử lý yêu cầu.";
        if (code === 401 || code === 403) message = "Groq API Key không hợp lệ hoặc chưa được cấp quyền. Kiểm tra key trong Groq Console.";
        else if (code === 429) message = "Groq đang giới hạn lượt gọi hoặc đã hết hạn mức. Hãy thử lại sau.";
        else if (code >= 500) message = "Máy chủ Groq đang bận. Hãy thử lại hoặc chuyển sang Gemini.";
        return NextResponse.json({ message, provider, providerStatus: code }, { status: code >= 400 && code < 500 ? code : 502 });
      }
      responseText = extractResponseText(provider, payload);
    } else {
      const modelsToTry = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
      let geminiResponse: Response | null = null;
      let payload: any = {};
      for (const model of modelsToTry) {
        const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: mode === "test" ? 0 : 0.1,
              maxOutputTokens: mode === "test" ? 60 : 1024
            }
          }),
          signal: AbortSignal.timeout(12000)
        });
        payload = await response.json().catch(() => ({}));
        geminiResponse = response;
        usedModel = model;
        if (response.ok) break;
        const code = Number(payload?.error?.code || response.status);
        console.error("Gemini transaction assistant failed:", { model, code, status: payload?.error?.status });
        if (code !== 503 && code !== 404) break;
      }
      if (!geminiResponse) return NextResponse.json({ message: "Không thể khởi tạo kết nối Gemini." }, { status: 502 });
      if (!geminiResponse.ok) {
        const code = Number(payload?.error?.code || geminiResponse.status);
        let message = "Gemini đang gặp sự cố. Vui lòng thử lại sau.";
        if (code === 400) message = "Gemini từ chối yêu cầu. Kiểm tra API Key hoặc dữ liệu gửi lên.";
        else if (code === 401 || code === 403) message = "Gemini không được cấp quyền cho API Key này.";
        else if (code === 404) message = "Model Gemini hiện không khả dụng với API Key này.";
        else if (code === 429) message = "Gemini đã hết hạn mức hoặc đang giới hạn tần suất.";
        else if (code === 503) message = "Gemini đang quá tải ở cả hai model dự phòng.";
        return NextResponse.json({ message, provider, providerStatus: code }, { status: code >= 400 && code < 500 ? code : 502 });
      }
      responseText = extractResponseText(provider, payload);
    }

    if (!responseText) return NextResponse.json({ message: providerName + " không trả về nội dung." }, { status: 502 });

    const cleaned = responseText.replace(new RegExp("^[\\u0060]{3}(?:json)?\\s*", "i"), "").replace(new RegExp("\\s*[\\u0060]{3}$"), "").trim();
    const jsonStart = cleaned.indexOf("{");
    const jsonEnd = cleaned.lastIndexOf("}");
    const jsonText = jsonStart >= 0 && jsonEnd > jsonStart ? cleaned.slice(jsonStart, jsonEnd + 1) : cleaned;
    let parsed: any;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      console.error("AI transaction returned invalid JSON:", { provider, model: usedModel, responseLength: responseText.length });
      return NextResponse.json({ message: providerName + " trả về dữ liệu chưa hợp lệ. Hãy thử lại." }, { status: 502 });
    }

    if (mode === "test") {
      return NextResponse.json({
        success: true,
        provider: providerName,
        model: usedModel,
        message: "Kết nối " + providerName + " thành công với " + usedModel + "."
      });
    }

    const rawItems = Array.isArray(parsed.transactions)
      ? parsed.transactions.slice(0, 20)
      : parsed.transaction && typeof parsed.transaction === "object"
        ? [parsed.transaction]
        : [];
    const unparsed = Array.isArray(parsed.unparsed)
      ? parsed.unparsed.filter((value: unknown) => typeof value === "string").slice(0, 20)
      : [];
    const transactions: Array<{
      amount: number;
      type: "Income" | "Expense";
      date: string;
      category: string;
      description: string;
    }> = [];

    for (const raw of rawItems) {
      const amount = Number(raw?.amount);
      const type = raw?.type === "Income" || raw?.type === "Expense" ? raw.type : null;
      const date = isValidIsoDate(raw?.date) ? raw.date : "";
      const description = typeof raw?.description === "string" ? raw.description.trim().slice(0, 500) : "";
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000_000 || !type || !date) {
        unparsed.push(description || "Một khoản chưa đủ số tiền, loại hoặc ngày.");
        continue;
      }

      const proposedCategory = typeof raw?.category === "string" ? raw.category.trim() : "";
      const matchedCategory = categories.find((item) =>
        item.type === type && normalizeCategory(item.name) === normalizeCategory(proposedCategory)
      );
      const fallbackCategory = categories.find((item) =>
        item.type === type && normalizeCategory(item.name) === "khac"
      ) || categories.find((item) => item.type === type);

      if (!matchedCategory && !fallbackCategory) {
        unparsed.push(description || "Không tìm thấy danh mục phù hợp cho một khoản.");
        continue;
      }

      transactions.push({
        amount,
        type,
        date,
        category: matchedCategory?.name || fallbackCategory!.name,
        description: description || input.slice(0, 500)
      });
    }

    if (transactions.length === 0) {
      return NextResponse.json({
        message: "AI chưa tách được giao dịch nào đủ dữ liệu để tự ghi nhận. Hãy nói rõ số tiền và nội dung.",
        transactions: [],
        unparsed
      }, { status: 422 });
    }

    return NextResponse.json({
      transactions,
      transaction: transactions[0],
      unparsed,
      provider: providerName,
      model: usedModel,
      message: providerName + " đã tách " + transactions.length + " giao dịch."
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return NextResponse.json({ message: "AI phản hồi quá lâu. Vui lòng thử lại." }, { status: 504 });
    }
    console.error("POST /api/ai/parse-transaction error:", error);
    return NextResponse.json({ message: "Không thể xử lý yêu cầu AI." }, { status: 500 });
  }
}

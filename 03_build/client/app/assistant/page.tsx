"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Message = { role: "user" | "assistant"; content: string; meta?: string };
const suggestions = [
  "Phân tích tình hình tài chính tháng này của tôi.",
  "Tôi đang chi tiêu nhiều nhất vào danh mục nào?",
  "Ngân sách nào có nguy cơ vượt mức?",
  "Dựa trên dòng tiền, tôi nên điều chỉnh điều gì trong tháng tới?"
];
function FormattedAnswer({ content }: { content: string }) {
  return (
    <div className="finfuture-answer space-y-4 text-[14px] leading-7 text-slate-700 dark:text-slate-200">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h2 className="border-b border-slate-100 pb-2 text-xl font-bold tracking-tight text-slate-900 dark:border-slate-700 dark:text-white">{children}</h2>,
          h2: ({ children }) => <h3 className="mt-5 flex items-center gap-2 text-base font-bold text-slate-900 before:h-5 before:w-1 before:rounded-full before:bg-indigo-500 dark:text-white">{children}</h3>,
          h3: ({ children }) => <h4 className="text-sm font-bold text-slate-900 dark:text-white">{children}</h4>,
          p: ({ children }) => <p className="leading-7">{children}</p>,
          strong: ({ children }) => <strong className="font-bold text-slate-950 dark:text-white">{children}</strong>,
          ul: ({ children }) => <ul className="my-2 list-disc space-y-1.5 pl-5 marker:text-indigo-500">{children}</ul>,
          ol: ({ children }) => <ol className="my-2 list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-indigo-500">{children}</ol>,
          li: ({ children }) => <li className="pl-1 leading-7">{children}</li>,
          blockquote: ({ children }) => <blockquote className="rounded-r-xl border-l-4 border-amber-400 bg-amber-50/80 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">{children}</blockquote>,
          table: ({ children }) => <div className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700"><table className="w-full min-w-[420px] border-collapse text-left text-xs sm:text-sm">{children}</table></div>,
          thead: ({ children }) => <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-100">{children}</thead>,
          th: ({ children }) => <th className="border-b border-slate-200 px-3 py-2.5 font-bold dark:border-slate-700">{children}</th>,
          td: ({ children }) => <td className="border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">{children}</td>,
          hr: () => <hr className="border-slate-200 dark:border-slate-700" />,
          a: ({ children, href }) => <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-indigo-600 underline decoration-indigo-300 underline-offset-2 dark:text-indigo-300">{children}</a>,
          code: ({ children, className }) => className
            ? <code className="block overflow-x-auto rounded-xl bg-slate-950 p-3 text-xs text-slate-100">{children}</code>
            : <code className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[.9em] text-indigo-700 dark:bg-slate-800 dark:text-indigo-200">{children}</code>,
          pre: ({ children }) => <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 text-xs text-slate-100">{children}</pre>
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

const modelOptions = [
  { id: "auto", label: "Tự động chuyển model (khuyên dùng)" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen · Phân tích sâu" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash · Cân bằng" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite · Tiết kiệm" },
  { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B · Groq" },
  { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B · Groq nhanh" },
  { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B · Groq" }
];

export default function AssistantPage() {
  const [model, setModel] = useState("auto");
  const [hasGemini, setHasGemini] = useState(false);
  const [hasGroq, setHasGroq] = useState(false);
  const [autoFallback, setAutoFallback] = useState(true);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/user/ai-settings", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      setHasGemini(Boolean(data.hasGeminiKey));
      setHasGroq(Boolean(data.hasGroqKey));
      setModel(typeof data.model === "string" ? data.model : "auto");
      setAutoFallback(data.autoFallback !== false);
    }).catch(() => setError("Không thể tải cấu hình AI."));
  }, []);

  async function ask(value = question) {
    const text = value.trim();
    if (!text || busy) return;
    if (!hasGemini && !hasGroq) {
      setError("Bạn chưa lưu API Key Gemini hoặc Groq. Hãy cấu hình tại tab Cấu hình AI.");
      return;
    }
    if (model.startsWith("gemini-") && !hasGemini) {
      setError("Bạn chưa lưu Gemini API Key. Hãy lưu key tại tab Cấu hình AI hoặc bật tự động chuyển model.");
      return;
    }
    if ((model.startsWith("openai/") || model.startsWith("qwen/")) && !hasGroq) {
      setError("Bạn chưa lưu Groq API Key. Hãy lưu key tại tab Cấu hình AI hoặc bật tự động chuyển model.");
      return;
    }
    setError("");
    setQuestion("");
    setMessages((current) => [...current, { role: "user", content: text }]);
    setBusy(true);
    try {
      const response = await fetch("/api/ai/financial-assistant", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, question: text })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "AI không thể trả lời.");
      const providerName = data.provider === "groq" ? "Groq" : "Gemini";
      const fallbackText = data.fallbackUsed ? " · Đã tự chuyển model dự phòng" : "";
      setMessages((current) => [...current, {
        role: "assistant", content: data.answer,
        meta: providerName + " · " + (data.modelLabel || data.model) + fallbackText + " · Dữ liệu đến " + new Date(data.asOf).toLocaleString("vi-VN")
      }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi khi gọi AI.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div><div className="mb-2 text-xs font-bold tracking-[.18em] text-indigo-500">FINFUTURE INTELLIGENCE</div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Trợ lý tài chính AI</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500 dark:text-slate-400">Phân tích thu chi, ngân sách và dòng tiền dựa trên dữ liệu thực tế trong tài khoản của bạn.</p></div>
        <Link href="/transactions" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Cấu hình API Key ↗</Link>
      </div>
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-7">
          <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-indigo-600 text-xl text-white">✦</span><div><div className="font-bold text-slate-900 dark:text-white">FinFuture AI Analyst</div><div className="text-xs text-slate-500">{hasGemini ? "Gemini đã kết nối" : "Chưa có Gemini key"} · {hasGroq ? "Groq đã kết nối" : "Chưa có Groq key"}</div></div></div>
          <div className="text-right text-xs text-slate-500 dark:text-slate-400">
            <div className="font-semibold text-slate-700 dark:text-slate-200">{modelOptions.find((option) => option.id === model)?.label || "Tự động"}</div>
            <div>{autoFallback ? "Tự động chuyển model đang bật" : "Chỉ dùng model đã chọn"}</div>
          </div>
        </div>
        <div className="border-b border-indigo-100 bg-indigo-50/70 px-5 py-3 text-xs leading-5 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
          Chế độ tự động sẽ thử các model lần lượt và chuyển nhà cung cấp khi gặp lỗi/quota. Để dự phòng chéo, hãy lưu cả Gemini API Key và Groq API Key.
        </div>
        <div className="min-h-[360px] space-y-5 bg-slate-50/70 p-4 dark:bg-slate-950/40 sm:p-7">
          {messages.length === 0 ? <div className="mx-auto max-w-2xl py-10 text-center">
            <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-indigo-100 text-2xl text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">✧</div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Bạn muốn hiểu rõ điều gì về tài chính?</h2>
            <p className="mt-2 text-sm text-slate-500">AI dùng ví, giao dịch 6 tháng gần nhất và ngân sách đang hoạt động.</p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">{suggestions.map((item) => <button key={item} onClick={() => void ask(item)} className="rounded-2xl border border-slate-200 bg-white p-3 text-left text-sm text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">{item}</button>)}</div>
          </div> : messages.map((message, index) => <div key={index} className={message.role === "user" ? "ml-auto max-w-[88%]" : "mr-auto max-w-[94%]"}>
            <div className={message.role === "user" ? "whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo-600 px-4 py-3 text-sm leading-7 text-white" : "rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"}>
              {message.role === "user" ? message.content : <FormattedAnswer content={message.content} />}
            </div>
            {message.meta && <div className="mt-1 px-2 text-[11px] text-slate-400">{message.meta}</div>}
          </div>)}
          {busy && <div className="mr-auto rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">FinFuture AI đang phân tích, nếu model chính bận sẽ tự chuyển model dự phòng…</div>}
          {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>}
        </div>
        <form onSubmit={(event) => { event.preventDefault(); void ask(); }} className="flex items-end gap-3 border-t border-slate-100 p-4 dark:border-slate-800 sm:p-5">
          <textarea value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void ask(); } }} rows={2} maxLength={1500} placeholder="Hỏi về thu nhập, chi tiêu, ngân sách, kế hoạch tiết kiệm…" className="min-h-12 flex-1 resize-y rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:ring-indigo-950" />
          <button disabled={busy || !question.trim()} className="rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Đang hỏi…" : "Gửi hỏi"}</button>
        </form>
      </section>
      <p className="mt-4 text-xs leading-6 text-slate-400">AI chỉ phân tích dữ liệu được ghi nhận trong FinFuture, không thay thế tư vấn tài chính chuyên nghiệp. Không gửi thông tin đăng nhập ngân hàng vào ô chat.</p>
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Provider = "gemini" | "groq";
const models = [
  { id: "auto", name: "Tự động lựa chọn model tốt nhất", provider: "auto", detail: "Ưu tiên model chính, tự chuyển model dự phòng khi lỗi hoặc hết quota." },
  { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", provider: "gemini", detail: "Phân tích sâu · Google Gemini" },
  { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", provider: "gemini", detail: "Cân bằng tốc độ và chất lượng" },
  { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite", provider: "gemini", detail: "Nhẹ và tiết kiệm" },
  { id: "openai/gpt-oss-120b", name: "GPT-OSS 120B", provider: "groq", detail: "Phân tích mạnh · Groq" },
  { id: "openai/gpt-oss-20b", name: "GPT-OSS 20B", provider: "groq", detail: "Phản hồi nhanh · Groq" },
  { id: "qwen/qwen3.8-27b", name: "Qwen 3.8 27B", provider: "groq", detail: "Model dự phòng · Groq" }
];

export default function AiSettingsPage() {
  const [provider, setProvider] = useState<Provider>("gemini");
  const [model, setModel] = useState("auto");
  const [autoFallback, setAutoFallback] = useState(true);
  const [autoApplyTransactions, setAutoApplyTransactions] = useState(false);
  const [geminiKey, setGeminiKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [hasGroqKey, setHasGroqKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/user/ai-settings", { cache: "no-store" });
    if (!response.ok) throw new Error("Không thể tải cấu hình AI.");
    const data = await response.json();
    setProvider(data.provider === "groq" ? "groq" : "gemini");
    setModel(data.model || "auto");
    setAutoFallback(data.autoFallback !== false);
    setAutoApplyTransactions(data.autoApplyTransactions === true);
    setHasGeminiKey(Boolean(data.hasGeminiKey));
    setHasGroqKey(Boolean(data.hasGroqKey));
  }
  useEffect(() => { void load().catch((e) => setError(e.message)); }, []);

  async function saveSettings() {
    setBusy(true); setError(""); setStatus("");
    try {
      const response = await fetch("/api/user/ai-settings", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model, autoFallback, autoApplyTransactions })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể lưu cấu hình.");
      setStatus("Đã lưu model mặc định và chế độ chuyển model tự động.");
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể lưu."); }
    finally { setBusy(false); }
  }

  async function saveKey(which: Provider) {
    const key = (which === "gemini" ? geminiKey : groqKey).trim();
    if (!key) { setError("Hãy nhập API Key trước khi lưu."); return; }
    setBusy(true); setError(""); setStatus("");
    try {
      const response = await fetch("/api/user/ai-settings", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: which, apiKey: key })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể lưu API Key.");
      if (which === "gemini") { setHasGeminiKey(true); setGeminiKey(""); }
      else { setHasGroqKey(true); setGroqKey(""); }
      setProvider(which);
      setStatus(data.message || "Đã lưu API Key an toàn.");
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể lưu API Key."); }
    finally { setBusy(false); }
  }

  async function deleteKey(which: Provider) {
    if (!window.confirm("Xóa API Key " + (which === "gemini" ? "Gemini" : "Groq") + " khỏi tài khoản?")) return;
    setBusy(true); setError(""); setStatus("");
    try {
      const response = await fetch("/api/user/ai-settings", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: which })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể xóa API Key.");
      if (which === "gemini") setHasGeminiKey(false); else setHasGroqKey(false);
      setStatus("Đã xóa API Key.");
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể xóa API Key."); }
    finally { setBusy(false); }
  }

  async function testConnection(which: Provider) {
    setTesting(true); setError(""); setStatus("");
    try {
      const response = await fetch("/api/ai/parse-transaction", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: which, mode: "test", categories: [] })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Kiểm tra kết nối thất bại.");
      setStatus("Kết nối thành công: " + (data.model || which));
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể kiểm tra kết nối."); }
    finally { setTesting(false); }
  }

  const keyValue = provider === "gemini" ? geminiKey : groqKey;
  const setKeyValue = provider === "gemini" ? setGeminiKey : setGroqKey;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-bold tracking-[.2em] text-indigo-500">FINFUTURE · SYSTEM PREFERENCES</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Cấu hình AI</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Quản lý API Key, model mặc định và cơ chế tự động dự phòng tại một nơi.</p></div>
        <Link href="/assistant" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">Mở Trợ lý AI ↗</Link>
      </div>

      {(error || status) && <div role="status" className={"mb-5 rounded-xl border px-4 py-3 text-sm " + (error ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-700")}>{error || status}</div>}

      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="mb-4"><h2 className="text-lg font-bold text-slate-900 dark:text-white">1. Nhà cung cấp và API Key</h2>
          <p className="mt-1 text-sm text-slate-500">Key được mã hóa phía máy chủ. Bạn có thể lưu đồng thời cả hai để dự phòng chéo.</p></div>
        <div className="grid gap-4 md:grid-cols-2">
          {(["gemini", "groq"] as Provider[]).map((which) => {
            const isGemini = which === "gemini";
            const exists = isGemini ? hasGeminiKey : hasGroqKey;
            const value = isGemini ? geminiKey : groqKey;
            return <div key={which} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-slate-900 dark:text-white">{isGemini ? "Google Gemini" : "Groq"}</h3>
                <span className={"rounded-full px-2.5 py-1 text-xs font-semibold " + (exists ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{exists ? "Đã lưu key" : "Chưa có key"}</span></div>
              <label className="mt-4 block text-sm font-medium text-slate-700 dark:text-slate-300">API Key {isGemini ? "Gemini" : "Groq"}</label>
              <input type={showKey ? "text" : "password"} autoComplete="off" value={value} onChange={(e) => isGemini ? setGeminiKey(e.target.value) : setGroqKey(e.target.value)}
                placeholder={exists ? "Key đang được lưu an toàn · nhập key mới để thay" : "Dán API Key vào đây"}
                className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-900 outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void saveKey(which)} disabled={busy || !value.trim()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Lưu API Key</button>
                <button type="button" onClick={() => void testConnection(which)} disabled={testing || !exists} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">{testing ? "Đang kiểm tra…" : "Kiểm tra"}</button>
                {exists && <button type="button" onClick={() => void deleteKey(which)} disabled={busy} className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50">Xóa key</button>}
                <button type="button" onClick={() => setShowKey((v) => !v)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:text-slate-200">{showKey ? "Ẩn" : "Hiện"}</button>
              </div>
              <a className="mt-3 inline-block text-xs font-semibold text-indigo-600 hover:underline" href={isGemini ? "https://aistudio.google.com/app/apikey" : "https://console.groq.com/keys"} target="_blank" rel="noreferrer">Lấy API Key ↗</a>
            </div>;
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">2. Model và chuyển đổi tự động</h2>
        <p className="mt-1 text-sm text-slate-500">Áp dụng làm lựa chọn mặc định cho Trợ lý AI. Khi bật dự phòng, hệ thống có thể chuyển sang model khác nếu model trước gặp lỗi, quá tải hoặc hết quota.</p>
        <label className="mt-5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Model mặc định</label>
        <select value={model} onChange={(e) => setModel(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
          {models.map((item) => <option key={item.id} value={item.id}>{item.name} — {item.detail}</option>)}
        </select>
        <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <input type="checkbox" checked={autoFallback} onChange={(e) => setAutoFallback(e.target.checked)} className="mt-1 h-4 w-4 accent-indigo-600" />
          <span><strong className="block text-sm text-slate-900 dark:text-white">Tự động chuyển model / nhà cung cấp</strong><span className="mt-1 block text-xs leading-5 text-slate-500">Nếu model chính bị giới hạn, lỗi xác thực hoặc quá tải, thử model dự phòng và key của nhà cung cấp còn lại (nếu đã lưu).</span></span>
        </label>
        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/20">
          <input type="checkbox" checked={autoApplyTransactions} onChange={(e) => setAutoApplyTransactions(e.target.checked)} className="mt-1 h-4 w-4 accent-emerald-600" />
          <span><strong className="block text-sm text-slate-900 dark:text-white">Tự động áp dụng giao dịch sau khi AI xử lý</strong><span className="mt-1 block text-xs leading-5 text-slate-500">Khi bật, giao dịch có đủ số tiền, loại, ngày, danh mục và ví sẽ được lưu ngay, đồng thời cập nhật số dư. Nếu thiếu thông tin hoặc chưa khớp danh mục, hệ thống sẽ không tự lưu.</span></span>
        </label>

        <button type="button" onClick={() => void saveSettings()} disabled={busy} className="mt-5 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50">{busy ? "Đang lưu…" : "Lưu cấu hình AI"}</button>
      </section>
      <p className="mt-5 text-xs leading-6 text-slate-400">Không chia sẻ API Key. FinFuture không hiển thị lại key đã lưu và chỉ dùng key trong các yêu cầu AI thuộc tài khoản của bạn.</p>
    </main>
  );
}

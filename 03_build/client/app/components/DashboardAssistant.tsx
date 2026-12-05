"use client";

import { useEffect, useState, type FormEvent } from "react";

type Wallet = { _id: string; name: string; type?: string; balance: number };
type Category = { _id?: string; name: string; type?: string };
type ParsedTransaction = { amount: number; type: "Income" | "Expense"; category: string; description?: string; date: string };

const money = (value: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(value || 0) + " ₫";

export default function DashboardAssistant({ wallets, onSaved }: { wallets: Wallet[]; onSaved: (transaction: any, walletId: string, amount: number, type: string) => void }) {
  const [input, setInput] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const fallback = true;
  const [hasGemini, setHasGemini] = useState(false);
  const [hasGroq, setHasGroq] = useState(false);
  const [walletId, setWalletId] = useState(wallets[0]?._id || "");
  const [parsed, setParsed] = useState<ParsedTransaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/user/ai-settings", { cache: "no-store" }),
      fetch("/api/categories", { cache: "no-store" }),
    ]).then(async ([settingsRes, categoriesRes]) => {
      const settings = settingsRes.ok ? await settingsRes.json() : {};
      const categoryData = categoriesRes.ok ? await categoriesRes.json() : [];
      if (cancelled) return;
      setHasGemini(Boolean(settings.hasGeminiKey));
      setHasGroq(Boolean(settings.hasGroqKey));
      setCategories(Array.isArray(categoryData) ? categoryData : []);
    }).catch(() => { if (!cancelled) setError("Không thể tải cấu hình AI."); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!wallets.some((wallet) => wallet._id === walletId) && wallets[0]) setWalletId(wallets[0]._id);
  }, [wallets, walletId]);

  async function analyze(event?: FormEvent) {
    event?.preventDefault();
    if (!input.trim() || busy) return;
    if (!hasGemini && !hasGroq) { setError("Bạn cần thêm Gemini hoặc Groq API Key trong Cấu hình AI."); return; }
    setBusy(true); setError(""); setMessage(""); setParsed(null);
    const first: "gemini" | "groq" = hasGroq ? "groq" : "gemini";
    const providers: ("gemini" | "groq")[] = [first];
    const other = first === "gemini" ? "groq" : "gemini";
    if (fallback && (other === "gemini" ? hasGemini : hasGroq)) providers.push(other);
    try {
      let result: any = null;
      let lastError = "AI chưa thể phân tích giao dịch.";
      for (const selectedProvider of providers) {
        const response = await fetch("/api/ai/parse-transaction", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: selectedProvider, mode: "parse", input: input.trim(), categories: categories.map((item) => ({ name: item.name, type: item.type })) })
        });
        const data = await response.json();
        if (response.ok) { result = data.transaction; break; }
        lastError = data.message || lastError;
        if (response.status >= 400 && response.status < 500 && ![400, 401, 403, 404, 409, 422, 429].includes(response.status)) break;
      }
      if (!result) throw new Error(lastError);
      setParsed({ amount: Number(result.amount), type: result.type, category: result.category || "", description: result.description || input.trim(), date: result.date || new Date().toISOString().slice(0, 10) });
      setMessage("AI đã nhận diện. Hãy kiểm tra và xác nhận trước khi lưu.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi khi phân tích.");
    } finally { setBusy(false); }
  }

  async function save() {
    if (!parsed || !walletId || saving) return;
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/transactions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet_id: walletId, category: parsed.category, amount: parsed.amount, type: parsed.type, description: parsed.description, date: parsed.date })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể lưu giao dịch.");
      onSaved(data, walletId, parsed.amount, parsed.type);
      setInput(""); setParsed(null); setMessage("Đã lưu giao dịch thành công.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu giao dịch.");
    } finally { setSaving(false); }
  }

  return (
    <section className="ff-quick-ai" aria-label="Nhập giao dịch bằng AI">
      <div className="ff-quick-ai-title"><span className="ff-quick-ai-icon">✦</span><div><strong>Nhập giao dịch bằng AI</strong><small>Ví dụ: Ăn trưa 65 nghìn bằng tiền mặt</small></div><span className="ff-quick-ai-tag">AI</span></div>
      <form className="ff-quick-ai-form" onSubmit={(event) => void analyze(event)}>
        <input value={input} onChange={(event) => { setInput(event.target.value); setError(""); }} placeholder="Bạn vừa thu hoặc chi khoản gì?" maxLength={1000} aria-label="Mô tả giao dịch" />
        <button type="submit" disabled={!input.trim() || busy || wallets.length === 0}>{busy ? "Đang xử lý…" : "Phân tích ✦"}</button>
      </form>
      {wallets.length === 0 && <p className="ff-quick-ai-note">Hãy tạo ví trước khi nhập giao dịch.</p>}
      {error && <p className="ff-quick-ai-error" role="alert">{error} {error.includes("API Key") && <a href="/settings/ai">Cấu hình AI</a>}</p>}
      {message && <p className="ff-quick-ai-message" role="status">{message}</p>}
      {parsed && <div className="ff-quick-ai-preview">
        <div className="ff-quick-ai-preview-grid">
          <label>Loại<select value={parsed.type} onChange={(event) => setParsed({ ...parsed, type: event.target.value as "Income" | "Expense" })}><option value="Expense">Chi tiêu</option><option value="Income">Thu nhập</option></select></label>
          <label>Số tiền<input type="number" min="1" value={parsed.amount} onChange={(event) => setParsed({ ...parsed, amount: Number(event.target.value) })} /></label>
          <label>Danh mục<input value={parsed.category} onChange={(event) => setParsed({ ...parsed, category: event.target.value })} list="ff-quick-ai-categories" /><datalist id="ff-quick-ai-categories">{categories.filter((item) => !item.type || item.type === parsed.type).map((item) => <option key={item._id || item.name} value={item.name} />)}</datalist></label>
          <label>Ví<select value={walletId} onChange={(event) => setWalletId(event.target.value)}>{wallets.map((wallet) => <option key={wallet._id} value={wallet._id}>{wallet.name}</option>)}</select></label>
          <label className="wide">Ghi chú<input value={parsed.description || ""} onChange={(event) => setParsed({ ...parsed, description: event.target.value })} /></label>
          <label>Ngày<input type="date" value={parsed.date} onChange={(event) => setParsed({ ...parsed, date: event.target.value })} /></label>
        </div>
        <div className="ff-quick-ai-confirm"><strong className={parsed.type === "Income" ? "income-text" : "expense-text"}>{parsed.type === "Income" ? "+" : "−"}{money(parsed.amount)}</strong><button type="button" onClick={() => void save()} disabled={saving || parsed.amount <= 0 || !parsed.category.trim() || !walletId}>{saving ? "Đang lưu…" : "Xác nhận lưu"}</button><button type="button" className="secondary" onClick={() => setParsed(null)}>Huỷ</button></div>
      </div>}
      <div className="ff-quick-ai-foot">Chỉ lưu sau khi bạn xác nhận.</div>
    </section>
  );
}

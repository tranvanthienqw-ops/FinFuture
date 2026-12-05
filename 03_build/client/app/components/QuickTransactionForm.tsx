"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { emitAppSignal } from "../../lib/app-signals";

type Wallet = { _id: string; name: string; balance?: number };
type Category = { _id?: string; name: string; type?: string };
type ParsedTransaction = {
  amount: number;
  type: "Income" | "Expense";
  date: string;
  category: string;
  description: string;
};
type AiBatch = {
  id: string;
  items: ParsedTransaction[];
  unparsed: string[];
  provider: string;
  walletId: string;
  status: "saving" | "saved" | "error" | "undone";
  totals?: { income: number; expense: number; net: number };
};

function localDateTimeValue(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) +
    "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
}

function createBatchId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    return (char === "x" ? random : (random & 3) | 8).toString(16);
  });
}

const money = (value: number) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(value || 0) + " ₫";

export default function QuickTransactionForm({
  wallets, transactions, onSaved, onBatchUndone
}: {
  wallets: Wallet[];
  transactions: any[];
  onSaved: (transaction: any, walletId: string, amount: number, type: string) => void;
  onBatchUndone: (batchId: string, walletId: string, net: number) => void;
}) {
  const [type, setType] = useState<"Expense" | "Income">("Expense");
  const [walletId, setWalletId] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(() => localDateTimeValue());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [voiceText, setVoiceText] = useState("");
  const [voiceInput, setVoiceInput] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [aiBatch, setAiBatch] = useState<AiBatch | null>(null);
  const recognitionRef = useRef<any>(null);
  const transcriptRef = useRef("");
  const batchApplyLockRef = useRef(false);

  async function applyAiBatch(batch: AiBatch) {
    if (batchApplyLockRef.current) return;
    if (!batch.walletId) {
      setVoiceError("Bạn chưa có ví để ghi nhận giao dịch. Hãy tạo hoặc chọn ví trước.");
      setAiBatch({ ...batch, status: "error" });
      return;
    }

    batchApplyLockRef.current = true;
    setAiBatch({ ...batch, status: "saving" });
    setVoiceError("");
    try {
      const response = await fetch("/api/transactions/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallet_id: batch.walletId,
          batch_id: batch.id,
          transactions: batch.items
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Không thể tự động lưu nhóm giao dịch.");

      const saved = Array.isArray(result.transactions) ? result.transactions : [];
      for (const transaction of saved) {
        onSaved(transaction, batch.walletId, Number(transaction.amount), transaction.type);
        emitAppSignal({ domain: "transaction", action: "saved", transactionId: transaction?._id });
      }

      const totals = result.totals || {
        income: batch.items.filter((item) => item.type === "Income").reduce((sum, item) => sum + item.amount, 0),
        expense: batch.items.filter((item) => item.type === "Expense").reduce((sum, item) => sum + item.amount, 0),
        net: batch.items.reduce((sum, item) => sum + (item.type === "Income" ? item.amount : -item.amount), 0)
      };
      setAiBatch({ ...batch, status: "saved", totals });
      setSuccess("Đã tự động ghi nhận " + saved.length + " giao dịch. Không cần xác nhận từng khoản.");
      emitAppSignal({ domain: "transaction", action: "ai_parsed", provider: batch.provider });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Không thể tự động lưu nhóm giao dịch.";
      setAiBatch({ ...batch, status: "error" });
      setVoiceError(message);
    } finally {
      batchApplyLockRef.current = false;
    }
  }

  async function analyzeVoice(text: string) {
    const input = text.trim();
    if (!input) {
      setVoiceError("Mình chưa nghe rõ nội dung. Hãy thử nói lại.");
      return;
    }
    if (!walletId || wallets.length === 0) {
      setVoiceError("Bạn cần tạo ít nhất một ví trước khi nhập giao dịch bằng AI.");
      return;
    }
    if (categories.length === 0) {
      setVoiceError("Danh mục đang tải hoặc chưa có. Hãy thử lại sau.");
      return;
    }

    setAiBusy(true);
    setVoiceError("");
    setSuccess("");
    setAiBatch(null);
    try {
      let response: Response | null = null;
      let result: any = null;
      let lastError = "Không thể kết nối AI.";
      for (const provider of ["groq", "gemini"]) {
        response = await fetch("/api/ai/parse-transaction", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider,
            mode: "parse",
            input,
            categories: categories.map((item) => ({
              name: item.name,
              type: item.type === "Income" ? "Income" : "Expense"
            }))
          })
        });
        result = await response.json().catch(() => ({}));
        if (response.ok) break;
        lastError = result.message || lastError;
        if (response.status >= 400 && response.status < 500 &&
            ![400, 401, 403, 404, 409, 422, 429].includes(response.status)) break;
      }

      const parsedItems = Array.isArray(result?.transactions)
        ? result.transactions
        : result?.transaction ? [result.transaction] : [];
      if (!response?.ok || parsedItems.length === 0) throw new Error(lastError);

      const validItems = parsedItems.filter((item: any) =>
        Number.isSafeInteger(Number(item.amount)) &&
        Number(item.amount) > 0 &&
        (item.type === "Income" || item.type === "Expense") &&
        typeof item.date === "string" &&
        typeof item.category === "string" &&
        item.category.trim().length > 0
      ).slice(0, 20) as ParsedTransaction[];

      if (validItems.length === 0) throw new Error("AI chưa xác định được giao dịch đủ dữ liệu để tự lưu.");
      const batch: AiBatch = {
        id: createBatchId(),
        items: validItems,
        unparsed: Array.isArray(result.unparsed) ? result.unparsed.filter((value: unknown) => typeof value === "string") : [],
        provider: result.provider || "AI",
        walletId,
        status: "saving"
      };

      setVoiceText(input);
      setVoiceInput("");
      setAiBatch(batch);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      await applyAiBatch(batch);
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : "Không thể phân tích nội dung bằng AI.");
    } finally {
      setAiBusy(false);
    }
  }

  async function undoAiBatch(batch: AiBatch) {
    if (batch.status !== "saved") return;
    if (!window.confirm("Hoàn tác toàn bộ " + batch.items.length + " giao dịch của lần nhập này? Số dư ví sẽ được khôi phục.")) return;
    setVoiceError("");
    try {
      const response = await fetch("/api/transactions/batch/" + encodeURIComponent(batch.id), { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Không thể hoàn tác nhóm giao dịch.");
      onBatchUndone(batch.id, batch.walletId, Number(result.net || 0));
      setAiBatch({ ...batch, status: "undone" });
      setSuccess("Đã hoàn tác " + Number(result.count || 0) + " giao dịch và khôi phục số dư ví.");
      emitAppSignal({ domain: "transaction", action: "deleted" });
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : "Không thể hoàn tác nhóm giao dịch.");
    }
  }

  function startVoiceAI() {
    setVoiceError("");
    setSuccess("");
    transcriptRef.current = "";
    setVoiceText("");
    setAiBatch(null);
    emitAppSignal({ domain: "transaction", action: "voice_started" });

    const SpeechRecognition = typeof window !== "undefined"
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      : null;
    if (!SpeechRecognition) {
      setVoiceError("Trình duyệt trên thiết bị chưa hỗ trợ nhận dạng giọng nói. Hãy thử Safari mới nhất và cấp quyền Microphone.");
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "vi-VN";
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.onresult = (event: any) => {
        let finalText = "";
        let interimText = "";
        for (let index = 0; index < event.results.length; index++) {
          const transcript = event.results[index]?.[0]?.transcript || "";
          if (event.results[index].isFinal) finalText += transcript + " ";
          else interimText += transcript;
        }
        transcriptRef.current = finalText.trim();
        setVoiceText((finalText + interimText).trim());
      };
      recognition.onerror = (event: any) => {
        setIsListening(false);
        const messages: Record<string, string> = {
          "not-allowed": "Microphone chưa được cấp quyền. Hãy cho phép FinFuture sử dụng Microphone.",
          "service-not-allowed": "Trình duyệt đang chặn dịch vụ nhận dạng giọng nói.",
          "no-speech": "Chưa nghe thấy giọng nói. Hãy nhấn Speak AI và nói lại.",
          "audio-capture": "Không tìm thấy microphone trên thiết bị."
        };
        setVoiceError(messages[event.error] || "Không thể nhận giọng nói (" + (event.error || "unknown") + ").");
      };
      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
        const spoken = transcriptRef.current.trim();
        if (spoken) void analyzeVoice(spoken);
      };
      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setVoiceError("Không thể khởi động Microphone. Hãy kiểm tra quyền truy cập rồi thử lại.");
    }
  }

  function stopVoiceAI() {
    try { recognitionRef.current?.stop(); }
    catch { setIsListening(false); }
  }

  useEffect(() => () => {
    try { recognitionRef.current?.abort(); } catch { /* ignore cleanup errors */ }
  }, []);

  useEffect(() => {
    if (!wallets.some((wallet) => wallet._id === walletId) && wallets[0]) {
      setWalletId(wallets[0]._id);
    }
  }, [wallets, walletId]);

  useEffect(() => {
    let active = true;
    fetch("/api/categories", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : [])
      .then((data) => { if (active) setCategories(Array.isArray(data) ? data : []); })
      .catch(() => { if (active) setError("Không thể tải danh mục. Bạn vẫn có thể thử tải lại trang."); });
    return () => { active = false; };
  }, []);

  const availableCategories = useMemo(
    () => categories.filter((item) => !item.type || item.type === type),
    [categories, type]
  );

  useEffect(() => {
    if (!availableCategories.some((item) => item.name === category)) {
      setCategory(availableCategories[0]?.name || "");
    }
  }, [availableCategories, category]);

  const today = new Date();
  const monthTransactions = transactions.filter((item) => {
    const transactionDate = new Date(item.date);
    return transactionDate.getMonth() === today.getMonth() &&
      transactionDate.getFullYear() === today.getFullYear();
  });
  const income = monthTransactions.filter((item) => item.type === "Income")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const expense = monthTransactions.filter((item) => item.type === "Expense")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const numericAmount = Number(amount);
    if (!walletId) { setError("Hãy tạo hoặc chọn một ví trước khi lưu."); return; }
    if (!category) { setError("Hãy chọn danh mục giao dịch."); return; }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) { setError("Vui lòng nhập số tiền hợp lệ."); return; }

    setSaving(true);
    try {
      const response = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallet_id: walletId,
          category,
          amount: numericAmount,
          type,
          description,
          date: new Date(date).toISOString()
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể lưu giao dịch.");
      emitAppSignal({ domain: "transaction", action: "saved", transactionId: data?._id });
      onSaved(data, walletId, numericAmount, type);
      setAmount("");
      setDescription("");
      setDate(localDateTimeValue());
      setSuccess("Đã lưu giao dịch.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu giao dịch.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section id="quick-transaction" className="ff-entry-card" aria-label="Thêm giao dịch nhanh">
      <div className="ff-entry-heading">
        <div>
          <span className="ff-entry-kicker">GHI NHẬN NGAY</span>
          <h2>Thêm giao dịch</h2>
          <p>Nhập nhanh khoản thu hoặc chi của bạn</p>
        </div>
        <span className="ff-entry-bolt" aria-hidden="true">↯</span>
      </div>

      <div className="ff-speak-ai" aria-label="Nhập giao dịch bằng giọng nói hoặc văn bản">
        <button
          type="button"
          className={isListening ? "ff-speak-button listening" : "ff-speak-button"}
          onClick={isListening ? stopVoiceAI : startVoiceAI}
          disabled={aiBusy}
        >
          <span className="ff-speak-icon" aria-hidden="true">{isListening ? "■" : "🎙"}</span>
          <span>
            <strong>{isListening ? "Đang nghe... Nhấn để dừng" : aiBusy ? "AI đang phân tích..." : "Speak AI"}</strong>
            <small>{isListening ? "Nói nhiều khoản thu/chi liên tiếp bằng tiếng Việt" : "Ví dụ: Hôm qua mua quạt 20k, nhận 100k rồi cho mẹ 10k"}</small>
          </span>
        </button>
        <form
          className="ff-speak-text-inline"
          onSubmit={(event) => { event.preventDefault(); void analyzeVoice(voiceInput); }}
        >
          <input
            id="ff-ai-text-input"
            type="text"
            maxLength={2000}
            value={voiceInput}
            onChange={(event) => setVoiceInput(event.target.value)}
            placeholder="Nhập nội dung giao dịch..."
            aria-label="Nhập giao dịch bằng văn bản"
            disabled={aiBusy || isListening}
          />
          <button type="submit" aria-label="Gửi nội dung cho AI" title="Gửi" disabled={aiBusy || isListening || !voiceInput.trim()}>
            {aiBusy ? "…" : "➤"}
          </button>
        </form>
        {voiceText && <p className="ff-speak-transcript">Đã nhận: {voiceText}</p>}
        {voiceError && <p className="ff-entry-feedback error" role="alert">{voiceError}</p>}

        {aiBatch && (
          <div className="ff-ai-batch" aria-live="polite">
            <div className="ff-ai-batch-heading">
              <div>
                <strong>{aiBatch.items.length} giao dịch được nhận diện</strong>
                <small>{aiBatch.provider} · Ví: {wallets.find((wallet) => wallet._id === aiBatch.walletId)?.name || "Ví đã chọn"}</small>
                <small>{aiBatch.status === "saving" ? "Đang tự động ghi nhận..." : aiBatch.status === "saved" ? "Đã lưu vào FinFuture" : aiBatch.status === "undone" ? "Đã hoàn tác" : "Chưa lưu được"}</small>
              </div>
              <span className={"ff-ai-batch-status " + aiBatch.status}>
                {aiBatch.status === "saving" ? "Đang lưu" : aiBatch.status === "saved" ? "Đã lưu" : aiBatch.status === "undone" ? "Đã hoàn tác" : "Lỗi"}
              </span>
            </div>
            <div className="ff-ai-batch-list">
              {aiBatch.items.map((item, index) => (
                <div className="ff-ai-batch-row" key={aiBatch.id + "-" + index}>
                  <div>
                    <strong>{item.description || item.category}</strong>
                    <small>{item.category} · {item.type === "Income" ? "Thu nhập" : "Chi tiêu"} · {new Date(item.date + "T12:00:00+07:00").toLocaleDateString("vi-VN")}</small>
                  </div>
                  <b className={item.type === "Income" ? "income-text" : "expense-text"}>
                    {item.type === "Income" ? "+" : "−"}{money(item.amount)}
                  </b>
                </div>
              ))}
            </div>
            <div className="ff-ai-batch-totals">
              <span>Thu <b className="income-text">{money(aiBatch.totals?.income ?? aiBatch.items.filter((item) => item.type === "Income").reduce((sum, item) => sum + item.amount, 0))}</b></span>
              <span>Chi <b className="expense-text">{money(aiBatch.totals?.expense ?? aiBatch.items.filter((item) => item.type === "Expense").reduce((sum, item) => sum + item.amount, 0))}</b></span>
              <span>Ròng <b>{money(aiBatch.totals?.net ?? aiBatch.items.reduce((sum, item) => sum + (item.type === "Income" ? item.amount : -item.amount), 0))}</b></span>
            </div>
            {aiBatch.unparsed.length > 0 && (
              <p className="ff-ai-batch-unparsed">Chưa tự ghi nhận vì thiếu thông tin: {aiBatch.unparsed.join("; ")}</p>
            )}
            {aiBatch.status === "error" && (
              <button type="button" className="ff-ai-batch-retry" onClick={() => void applyAiBatch(aiBatch)}>
                Thử lưu lại nhóm này
              </button>
            )}
            {aiBatch.status === "saved" && (
              <button type="button" className="ff-ai-batch-retry" onClick={() => void undoAiBatch(aiBatch)}>
                Hoàn tác cả nhóm giao dịch
              </button>
            )}
          </div>
        )}
      </div>

      <form onSubmit={submit}>
        <div className="ff-entry-type" role="group" aria-label="Loại giao dịch">
          <button type="button" className={type === "Expense" ? "active expense" : ""} onClick={() => setType("Expense")}>↓　Chi tiêu</button>
          <button type="button" className={type === "Income" ? "active income" : ""} onClick={() => setType("Income")}>↑　Thu nhập</button>
        </div>
        <div className="ff-entry-fields">
          <label className="ff-entry-field ff-entry-date">
            <span>Ngày &amp; giờ</span>
            <input type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)} required />
          </label>
          <label className="ff-entry-field">
            <span>Ví</span>
            <select value={walletId} onChange={(event) => setWalletId(event.target.value)} required>
              <option value="">Chọn ví</option>
              {wallets.map((wallet) => <option key={wallet._id} value={wallet._id}>{wallet.name}</option>)}
            </select>
          </label>
          <label className="ff-entry-field">
            <span>Danh mục</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)} required>
              <option value="">Chọn danh mục</option>
              {availableCategories.map((item) => <option key={item._id || item.name} value={item.name}>{item.name}</option>)}
            </select>
          </label>
          <label className="ff-entry-field ff-entry-amount">
            <span>Số tiền (VND)</span>
            <input type="number" inputMode="decimal" min="1" step="1" placeholder="0" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          </label>
          <label className="ff-entry-field ff-entry-note">
            <span>Ghi chú (tuỳ chọn)</span>
            <input type="text" maxLength={500} placeholder="Nhập ghi chú..." value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
        </div>
        {wallets.length === 0 && <p className="ff-entry-feedback">Bạn chưa có ví. Hãy tạo ví trong mục Ví của tôi trước.</p>}
        {error && <p className="ff-entry-feedback error" role="alert">{error}</p>}
        {success && <p className="ff-entry-feedback success" role="status">{success}</p>}
        <button className="ff-entry-submit" type="submit" disabled={saving || wallets.length === 0 || !amount || !category}>
          {saving ? "Đang lưu..." : "✓　Lưu giao dịch"}
        </button>
      </form>

      <div className="ff-entry-summary">
        <div><span>Thu nhập tháng này</span><strong className="income-text">{money(income)}</strong></div>
        <div><span>Chi tiêu tháng này</span><strong className="expense-text">{money(expense)}</strong></div>
        <div><span>Số dư ròng</span><strong>{money(income - expense)}</strong></div>
      </div>
    </section>
  );
}

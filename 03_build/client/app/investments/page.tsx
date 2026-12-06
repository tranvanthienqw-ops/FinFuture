"use client";
import { fetchCachedJson } from "../../lib/reference-data-cache";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

type Wallet = { _id: string; name: string; type: "Cash" | "Bank" | "E-wallet"; balance: number };
type Transaction = { _id: string; amount: number; type: "Income" | "Expense"; date: string };
type LiveBankRate = {
  walletId: string;
  walletName: string;
  bankName: string;
  annualRate: number | null;
  termMonths: number;
  channel: string;
  minimumDepositVnd: number | null;
  conditions: string;
  effectiveDate: string;
  sourceUrl: string | null;
  sourceTitle: string | null;
  verified: boolean;
};
type RateResponse = {
  rates: LiveBankRate[];
  citations: { url: string; title: string }[];
  searchSuggestions?: string;
  updatedAt: string;
  model: string;
  message?: string;
};

const currency = (value: number) => Math.round(value).toLocaleString("vi-VN") + " ₫";
const monthLabel = (value: number) => String(value) + " tháng";
const termOptions = [1, 2, 3, 6, 9, 12, 13, 18, 24, 36];

export default function InvestmentsPage() {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [monthlyExpenseInput, setMonthlyExpenseInput] = useState("");
  const [upcomingInput, setUpcomingInput] = useState("0");
  const [reserveMonths, setReserveMonths] = useState(3);
  const [termMonths, setTermMonths] = useState(12);
  const [geminiKey, setGeminiKey] = useState("");
  const [aiProvider, setAiProvider] = useState<"gemini" | "groq">("gemini");
  const [ratesModel, setRatesModel] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [hasGroqKey, setHasGroqKey] = useState(false);
  const [autoFallback, setAutoFallback] = useState(true);
  const [showKey, setShowKey] = useState(false);
  const [liveRates, setLiveRates] = useState<LiveBankRate[]>([]);
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState("");
  const [searchSuggestionsHtml, setSearchSuggestionsHtml] = useState("");
  const [ratesTerm, setRatesTerm] = useState<number | null>(null);
  const [ratesWalletSignature, setRatesWalletSignature] = useState("");
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesError, setRatesError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiAdvice, setAiAdvice] = useState("");
  const [aiError, setAiError] = useState("");
  const [aiModel, setAiModel] = useState("");
  const [selectedWalletId, setSelectedWalletId] = useState("");
  const autoQueryToken = useRef("");

  useEffect(() => {
    let cancelled = false;
    async function loadAiSettings() {
      try {
        const response = await fetch("/api/user/ai-settings", { cache: "no-store" });
        if (!response.ok) return;
        const settings = await response.json();
        if (!cancelled) {
          setHasGeminiKey(Boolean(settings.hasGeminiKey));
          setHasGroqKey(Boolean(settings.hasGroqKey));
          setAutoFallback(settings.autoFallback !== false);
          if (settings.provider === "groq" || settings.provider === "gemini") {
            const preferred = settings.provider as "gemini" | "groq";
            const preferredHasKey = preferred === "groq" ? settings.hasGroqKey : settings.hasGeminiKey;
            const alternateHasKey = preferred === "groq" ? settings.hasGeminiKey : settings.hasGroqKey;
            setAiProvider(!preferredHasKey && alternateHasKey ? (preferred === "groq" ? "gemini" : "groq") : preferred);
          }
        }
      } catch { /* AI configuration is optional. */ }
    }
    void loadAiSettings();
    void loadData();
    return () => { cancelled = true; };
  }, []);
  async function loadData() {
    setLoading(true);
    setLoadError("");
    try {
      const results = await Promise.all([
        fetchCachedJson<any[]>("/api/wallets"),
        fetch(`/api/transactions?since=${encodeURIComponent(new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString())}`, { cache: "no-store" })
      ]);
      if (!results[1].ok) {
        throw new Error("Không thể tải dữ liệu tài chính. Hãy đăng nhập lại hoặc kiểm tra kết nối cơ sở dữ liệu.");
      }
      const walletData = results[0];
      const transactionData = await results[1].json();
      setWallets(Array.isArray(walletData) ? walletData : []);
      setTransactions(Array.isArray(transactionData) ? transactionData : []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Không thể tải dữ liệu.");
    } finally {
      setLoading(false);
    }
  }

  const bankWallets = useMemo(() => wallets.filter((wallet) => wallet.type === "Bank"), [wallets]);
  const selectedBankWallet = bankWallets.find((wallet) => wallet._id === selectedWalletId) || bankWallets[0] || null;
  const totalAssets = useMemo(
    () => wallets.reduce((sum, wallet) => sum + Math.max(0, Number(wallet.balance) || 0), 0),
    [wallets]
  );

  const monthlyExpenseFromHistory = useMemo(() => {
    const since = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const total = transactions
      .filter((item) => item.type === "Expense" && new Date(item.date).getTime() >= since)
      .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    return Math.round(total / 3);
  }, [transactions]);

  const monthlyIncome = useMemo(() => {
    const since = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const total = transactions
      .filter((item) => item.type === "Income" && new Date(item.date).getTime() >= since)
      .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    return Math.round(total / 3);
  }, [transactions]);

  const monthlyExpenses = monthlyExpenseInput.trim() === ""
    ? monthlyExpenseFromHistory
    : Math.max(0, Number(monthlyExpenseInput) || 0);
  const upcomingExpenses = Math.max(0, Number(upcomingInput) || 0);
  const fallbackReserve = monthlyExpenses > 0 ? 0 : totalAssets * 0.7;
  const reserveAmount = Math.min(totalAssets, Math.max(fallbackReserve, monthlyExpenses * reserveMonths + upcomingExpenses));
  const investableAmount = Math.max(0, totalAssets - reserveAmount);

  const rateByWallet = useMemo(
    () => new Map(liveRates.map((rate) => [rate.walletId, rate])),
    [liveRates]
  );

  const bankComparisons = bankWallets.map((wallet) => {
    const rate = rateByWallet.get(wallet._id) || null;
    const interest = rate?.verified && rate.annualRate !== null
      ? investableAmount * (rate.annualRate / 100) * (termMonths / 12)
      : null;
    return { wallet, rate, interest };
  });

  const bestComparison = bankComparisons
    .filter((item) => item.rate?.verified && item.rate.annualRate !== null)
    .reduce<(typeof bankComparisons)[number] | null>(
      (best, current) => !best || (current.rate?.annualRate ?? 0) > (best.rate?.annualRate ?? 0) ? current : best,
      null
    );

  const selectedComparison = bankComparisons.find((item) => item.wallet._id === selectedBankWallet?._id) || null;
  const selectedRate = selectedComparison?.rate?.verified ? selectedComparison.rate.annualRate : null;
  const estimatedInterest = selectedRate
    ? investableAmount * (selectedRate / 100) * (termMonths / 12)
    : 0;
  const estimatedMaturity = investableAmount + estimatedInterest;

  useEffect(() => {
    if (bankWallets.length > 0 && !bankWallets.some((wallet) => wallet._id === selectedWalletId)) {
      setSelectedWalletId(bankWallets[0]._id);
    }
    if (bankWallets.length === 0 && selectedWalletId) setSelectedWalletId("");
  }, [bankWallets, selectedWalletId]);

  const activeAiKey = (aiProvider === "groq" ? hasGroqKey : hasGeminiKey) ? "saved-key" : "";

  const fetchLiveRates = useCallback(async (key: string, term: number, provider: "gemini" | "groq", forceRefresh = false) => {
    if (!key.trim() || bankWallets.length === 0) return;
    const walletSignature = bankWallets.map((wallet) => wallet._id + ":" + wallet.name).join("|");
    const cacheKey = "finfuture_bank_rates_v1:" + provider + ":" + term + ":" + walletSignature;
    if (!forceRefresh) {
      try {
        const cached = window.sessionStorage.getItem(cacheKey);
        if (cached) {
          const entry = JSON.parse(cached) as { savedAt: number; data: RateResponse };
          if (Date.now() - entry.savedAt < 6 * 60 * 60 * 1000 && Array.isArray(entry.data?.rates)) {
            setLiveRates(entry.data.rates);
            setRatesUpdatedAt(entry.data.updatedAt || new Date(entry.savedAt).toISOString());
            setRatesModel(entry.data.model || "");
            setSearchSuggestionsHtml(typeof entry.data.searchSuggestions === "string" ? entry.data.searchSuggestions : "");
            setRatesTerm(term);
            setRatesWalletSignature(walletSignature);
            return;
          }
        }
      } catch {
        // Ignore malformed or unavailable session cache.
      }
    }
    setRatesLoading(true);
    setRatesError("");
    try {
      const alternate: "gemini" | "groq" = provider === "gemini" ? "groq" : "gemini";
      const providers: ("gemini" | "groq")[] = [provider];
      const alternateHasKey = alternate === "gemini" ? hasGeminiKey : hasGroqKey;
      if (autoFallback && alternateHasKey) providers.push(alternate);
      let data: RateResponse | null = null;
      let usedProvider = provider;
      let lastError = provider + " không thể tra cứu lãi suất.";
      for (const candidate of providers) {
        const response = await fetch("/api/ai/bank-rates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: candidate, termMonths: term })
        });
        const result = await response.json() as RateResponse;
        if (response.ok) { data = result; usedProvider = candidate; break; }
        lastError = result.message || candidate + " không thể tra cứu lãi suất.";
      }
      if (!data) throw new Error(lastError);
      setLiveRates(Array.isArray(data.rates) ? data.rates : []);
      setRatesUpdatedAt(data.updatedAt || "");
      setRatesModel((data.model || "") + (usedProvider !== provider ? " · model dự phòng" : ""));
      setSearchSuggestionsHtml(typeof data.searchSuggestions === "string" ? data.searchSuggestions : "");
      setRatesTerm(term);
      setRatesWalletSignature(walletSignature);
      try {
        window.sessionStorage.setItem(cacheKey, JSON.stringify({
          savedAt: Date.now(),
          data: {
            rates: Array.isArray(data.rates) ? data.rates : [],
            updatedAt: data.updatedAt || "",
            model: data.model || "",
            searchSuggestions: typeof data.searchSuggestions === "string" ? data.searchSuggestions : ""
          }
        }));
      } catch {
        // Cache is optional; the live result is still displayed.
      }
    } catch (error) {
      setRatesError(error instanceof Error ? error.message : "Không thể lấy lãi suất bằng AI.");
    } finally {
      setRatesLoading(false);
    }
  }, [bankWallets, hasGeminiKey, hasGroqKey, autoFallback]);

  useEffect(() => {
    if (loading || bankWallets.length === 0 || !activeAiKey) return;
    const walletSignature = bankWallets.map((wallet) => wallet._id + ":" + wallet.name).join("|");
    const token = aiProvider + "|" + String(termMonths) + "|" + walletSignature + "|" + activeAiKey;
    if (autoQueryToken.current === token) return;
    autoQueryToken.current = token;
    void fetchLiveRates(activeAiKey, termMonths, aiProvider);
  }, [loading, bankWallets, activeAiKey, aiProvider, termMonths, fetchLiveRates]);

  async function refreshRates() {
    if (!activeAiKey) {
      setRatesError("Hãy nhập và lưu API Key cùng model tại tab Cấu hình AI trước khi tra cứu.");
      return;
    }
    const walletSignature = bankWallets.map((wallet) => wallet._id + ":" + wallet.name).join("|");
    autoQueryToken.current = aiProvider + "|" + String(termMonths) + "|" + walletSignature + "|" + activeAiKey;
    await fetchLiveRates(activeAiKey, termMonths, aiProvider, true);
  }

  async function askGemini() {
    const hasKey = aiProvider === "groq" ? hasGroqKey : hasGeminiKey;
    if (!hasKey) {
      setAiError("Hãy lưu API Key ở tab Cấu hình AI trước khi sử dụng AI.");
      return;
    }
    setAiBusy(true);
    setAiError("");
    setAiAdvice("");
    setAiModel("");
    try {
      const primaryHasKey = aiProvider === "gemini" ? hasGeminiKey : hasGroqKey;
      const alternateProvider: "gemini" | "groq" = aiProvider === "gemini" ? "groq" : "gemini";
      const alternateHasKey = alternateProvider === "gemini" ? hasGeminiKey : hasGroqKey;
      const providers: ("gemini" | "groq")[] = [primaryHasKey ? aiProvider : alternateProvider];
      if (autoFallback && alternateHasKey && primaryHasKey) providers.push(alternateProvider);
      let result: any = null;
      let lastError = "Không thể gọi AI.";
      for (const provider of providers) {
        const response = await fetch("/api/ai/investment-advice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider,
            profile: {
              totalAssets,
              monthlyIncome,
              monthlyExpenses,
              reserveMonths,
              reserveAmount,
              upcomingExpenses,
              investableAmount,
              termMonths,
              selectedBank: selectedBankWallet?.name || "Chưa có ví ngân hàng",
              annualRate: selectedRate || 0,
              estimatedInterest
            }
          })
        });
        const data = await response.json();
        if (response.ok) { result = data; break; }
        lastError = data.message || "Không thể gọi AI.";
        if (!autoFallback) break;
      }
      if (!result) throw new Error(lastError);
      setAiAdvice(result.advice || "");
      setAiModel(result.model || "");
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "AI hiện chưa thể tạo nhận xét.");
    } finally {
      setAiBusy(false);
    }
  }
  const displayUpdatedAt = ratesUpdatedAt
    ? new Date(ratesUpdatedAt).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })
    : "";

  return (
    <div className="space-y-7">
      <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <span className="h-2 w-2 rounded-full bg-indigo-500" /> FINFUTURE INTELLIGENCE
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Trợ lý đầu tư</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            AI tìm biểu lãi suất mới nhất trên web cho đúng các ngân hàng có trong ví của bạn, sau đó so sánh cùng kỳ hạn.
          </p>
        </div>
        <button onClick={() => void loadData()} disabled={loading} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:border-indigo-200 hover:text-indigo-700 disabled:opacity-50">
          {loading ? "Đang cập nhật..." : "↻ Cập nhật số dư"}
        </button>
      </section>

      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
        <strong>Lưu ý:</strong> Đây là mô phỏng giáo dục tài chính, không phải cam kết lợi nhuận. Mình không phải cố vấn tài chính. Lãi suất thực nhận phụ thuộc số tiền gửi, điều kiện từng sản phẩm và biểu lãi suất tại thời điểm mở sổ.
      </div>

      {loadError && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{loadError}</div>}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-4">{[1, 2, 3, 4].map((item) => <div key={item} className="h-28 animate-pulse rounded-2xl bg-slate-100" />)}</div>
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">Tổng số dư tất cả ví</p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{currency(totalAssets)}</p>
              <p className="mt-1 text-xs text-slate-400">{wallets.length} ví do bạn khai báo</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">Chi tiêu bình quân/tháng</p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{currency(monthlyExpenses)}</p>
              <p className="mt-1 text-xs text-slate-400">90 ngày gần nhất hoặc số bạn nhập</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">Quỹ dự phòng đề xuất</p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-700">{currency(reserveAmount)}</p>
              <p className="mt-1 text-xs text-slate-400">{reserveMonths} tháng chi tiêu + khoản sắp dùng</p>
            </div>
            <div className="rounded-2xl border border-indigo-200 bg-indigo-600 p-5 text-white shadow-sm">
              <p className="text-sm text-indigo-100">Có thể cân nhắc gửi</p>
              <p className="mt-2 text-2xl font-bold tracking-tight">{currency(investableAmount)}</p>
              <p className="mt-1 text-xs text-indigo-100">Sau khi trừ quỹ dự phòng</p>
            </div>
          </section>

          <section className="grid gap-6 xl:grid-cols-[1.05fr_.95fr]">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Ví của bạn trong FinFuture</h2>
                  <p className="mt-1 text-sm text-slate-500">Chỉ liệt kê ví thuộc tài khoản đang đăng nhập.</p>
                </div>
                <Link href="/" className="text-sm font-semibold text-indigo-600 hover:text-indigo-800">Quản lý ví →</Link>
              </div>
              {wallets.length > 0 ? (
                <div className="mt-4 space-y-3">
                  {wallets.map((wallet) => (
                    <div key={wallet._id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className={"grid h-10 w-10 place-items-center rounded-xl text-lg " + (wallet.type === "Bank" ? "bg-blue-100" : wallet.type === "E-wallet" ? "bg-violet-100" : "bg-amber-100")}>
                          {wallet.type === "Bank" ? "🏦" : wallet.type === "E-wallet" ? "📱" : "💵"}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-800">{wallet.name}</p>
                          <p className="text-xs text-slate-500">{wallet.type === "Bank" ? "Ví ngân hàng" : wallet.type === "E-wallet" ? "Ví điện tử" : "Tiền mặt"}</p>
                        </div>
                      </div>
                      <p className="font-bold tabular-nums text-slate-900">{currency(wallet.balance)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
                  <p className="font-semibold text-slate-800">Bạn chưa có ví trong FinFuture</p>
                  <Link href="/" className="mt-3 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Thêm ví của tôi</Link>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">Thiết lập mức an toàn</h2>
              <p className="mt-1 text-sm text-slate-500">Chọn quỹ dự phòng trước khi mô phỏng tiền gửi.</p>
              <div className="mt-5 space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Chi tiêu thiết yếu mỗi tháng (VND)</span>
                  <input type="number" min="0" value={monthlyExpenseInput} onChange={(event) => setMonthlyExpenseInput(event.target.value)} placeholder={String(monthlyExpenseFromHistory || 0)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" />
                  <span className="mt-1 block text-xs text-slate-400">{monthlyExpenseInput.trim() === "" && monthlyExpenseFromHistory > 0 ? "Tự tính từ giao dịch chi tiêu 90 ngày gần đây" : monthlyExpenseInput.trim() !== "" ? "Theo số tiền bạn nhập" : "Chưa có lịch sử chi tiêu; tạm giữ lại 70% tài sản để thận trọng"}</span>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Giữ quỹ dự phòng</span>
                  <select value={reserveMonths} onChange={(event) => setReserveMonths(Number(event.target.value))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50">
                    <option value={3}>3 tháng chi tiêu</option>
                    <option value={6}>6 tháng chi tiêu (thận trọng hơn)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Khoản cần dùng trong 30 ngày tới (VND)</span>
                  <input type="number" min="0" value={upcomingInput} onChange={(event) => setUpcomingInput(event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" />
                </label>
                <div className="rounded-xl bg-slate-50 p-4">
                  <div className="flex justify-between text-sm"><span className="text-slate-500">Giữ lại</span><strong className="text-slate-900">{currency(reserveAmount)}</strong></div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-500" style={{ width: totalAssets > 0 ? String(Math.min(100, reserveAmount / totalAssets * 100)) + "%" : "0%" }} /></div>
                  <div className="mt-3 flex justify-between text-sm"><span className="text-slate-500">Có thể gửi</span><strong className="text-indigo-700">{currency(investableAmount)}</strong></div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-indigo-500" style={{ width: totalAssets > 0 ? String(Math.min(100, investableAmount / totalAssets * 100)) + "%" : "0%" }} /></div>
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Lãi suất ngân hàng tìm trực tiếp bằng AI</h2>
                  <p className="mt-1 text-sm text-slate-500">AI tra cứu web khi bạn cập nhật, chỉ tìm các ngân hàng có trong ví Bank của bạn. Không lưu sẵn lãi suất trong code hay cơ sở dữ liệu.</p>
                </div>
                <label className="w-full md:w-44">
                  <span className="mb-1 block text-xs font-semibold text-slate-500">Kỳ hạn so sánh</span>
                  <select value={termMonths} onChange={(event) => { setTermMonths(Number(event.target.value)); setLiveRates([]); setRatesTerm(null); setRatesWalletSignature(""); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50">
                    {termOptions.map((term) => <option key={term} value={term}>{monthLabel(term)}</option>)}
                  </select>
                </label>
              </div>

              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Đồng bộ cấu hình từ Giao dịch</p>
                  <p className="mt-1 font-semibold text-slate-900">{aiProvider === "groq" ? "Groq · GPT-OSS 120B + Browser Search" : "Google · Gemini 3.8 Flash + Google Search"}</p>
                  <p className="mt-1 text-xs text-slate-500">{activeAiKey ? "API Key đã được lưu an toàn trong tài khoản." : "Chưa có API Key cho model đang chọn. Hãy cấu hình ở tab Cấu hình AI."}</p>
                </div>
                <Link href="/settings/ai" className="inline-flex shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">Cấu hình AI ở Giao dịch ↗</Link>
              </div>
              <div className="mt-3 flex justify-end">
                <button onClick={() => void refreshRates()} disabled={ratesLoading || bankWallets.length === 0 || !activeAiKey} className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50">
                  {ratesLoading ? (aiProvider === "groq" ? "Groq đang tìm trên web..." : "Gemini đang tìm trên web...") : "✦ Cập nhật bằng model AI đã chọn"}
                </button>
              </div>

              {ratesError && <div role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{ratesError}</div>}

              {bankWallets.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-600">
                  Bạn chưa có ví ngân hàng. Thêm ví loại “Bank” trong Dashboard để model AI đã chọn tìm lãi suất cho ngân hàng đó.
                </div>
              ) : (
                <>
                  {ratesLoading && <div className="mt-4 flex items-center gap-3 rounded-xl bg-indigo-50 p-4 text-sm text-indigo-800"><span className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />{aiProvider === "groq" ? "Groq Browser Search" : "Gemini Google Search"} đang tìm biểu lãi suất, kiểm tra đúng kỳ hạn {monthLabel(termMonths)} và nguồn dẫn...</div>}
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                          <th className="px-3 py-3 font-semibold">Ví ngân hàng của bạn</th>
                          <th className="px-3 py-3 text-right font-semibold">Số dư hiện có</th>
                          <th className="px-3 py-3 text-right font-semibold">Lãi suất AI tìm được</th>
                          <th className="px-3 py-3 text-right font-semibold">Lãi dự kiến*</th>
                          <th className="px-3 py-3 text-right font-semibold">Nguồn</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bankComparisons.map((item) => {
                          const isBest = Boolean(item.rate?.verified && bestComparison?.wallet._id === item.wallet._id);
                          return (
                            <tr key={item.wallet._id} className={"border-b border-slate-50 last:border-0 " + (isBest ? "bg-emerald-50/70" : "")}>
                              <td className="px-3 py-4">
                                <div className="font-semibold text-slate-900">{item.rate?.bankName || item.wallet.name}</div>
                                <div className="mt-1 text-xs text-slate-500">{item.wallet.name}{isBest && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">LÃI CAO NHẤT</span>}</div>
                              </td>
                              <td className="px-3 py-4 text-right tabular-nums text-slate-700">{currency(item.wallet.balance)}</td>
                              <td className="px-3 py-4 text-right">{item.rate?.verified && item.rate.annualRate !== null ? <strong className="text-lg tabular-nums text-emerald-700">{item.rate.annualRate.toFixed(2)}%</strong> : <span className="text-xs text-slate-400">{ratesTerm === termMonths ? "Chưa xác minh được" : "Chưa tra cứu"}</span>}</td>
                              <td className="px-3 py-4 text-right tabular-nums text-slate-700">{item.interest === null ? "—" : currency(item.interest)}</td>
                              <td className="px-3 py-4 text-right">{item.rate?.verified && item.rate.sourceUrl ? <a href={item.rate.sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-indigo-600 hover:underline">{item.rate.sourceTitle || "Mở nguồn"}</a> : <span className="text-xs text-slate-400">Không có nguồn</span>}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {ratesUpdatedAt && ratesTerm === termMonths && <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-slate-500"><span>{aiProvider === "groq" ? "Groq Browser Search" : "Gemini Google Search"} · {ratesModel} · Cập nhật lúc {displayUpdatedAt} · {liveRates.filter((item) => item.verified).length}/{bankWallets.length} ngân hàng có kết quả kèm nguồn xác minh.</span><span>Cùng kỳ hạn {monthLabel(termMonths)}, cùng kênh online.</span></div>}
                  {searchSuggestionsHtml && <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white p-2"><p className="mb-1 px-2 text-xs font-semibold text-slate-500">Gợi ý tìm kiếm Google</p><iframe title="Google Search suggestions" srcDoc={searchSuggestionsHtml} sandbox="allow-popups allow-popups-to-escape-sandbox" className="h-16 w-full border-0" /></div>}
                  <p className="mt-3 text-xs leading-5 text-slate-500">*Lãi dự kiến dùng cùng một số tiền có thể gửi ({currency(investableAmount)}) để so sánh công bằng; mức lãi thực tế có thể phụ thuộc số tiền gửi, điều kiện ưu đãi và ngày mở sổ.</p>
                </>
              )}
            </div>

            <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <h2 className="text-lg font-bold text-slate-900">Ngân hàng để mô phỏng</h2>
                {selectedBankWallet ? (
                  <div className="mt-4 space-y-4">
                    <label className="block">
                      <span className="mb-1.5 block text-sm font-semibold text-slate-700">Chọn trong các ví ngân hàng của bạn</span>
                      <select value={selectedBankWallet._id} onChange={(event) => setSelectedWalletId(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50">
                        {bankWallets.map((wallet) => <option key={wallet._id} value={wallet._id}>{wallet.name}</option>)}
                      </select>
                    </label>
                    <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 text-sm">
                      <div className="flex justify-between gap-3"><span className="text-slate-600">Ngân hàng</span><strong>{selectedComparison?.rate?.bankName || selectedBankWallet.name}</strong></div>
                      <div className="mt-2 flex justify-between gap-3"><span className="text-slate-600">Kỳ hạn</span><strong>{monthLabel(termMonths)}</strong></div>
                      <div className="mt-2 flex justify-between gap-3"><span className="text-slate-600">Tiền có thể cân nhắc gửi</span><strong className="text-indigo-700">{currency(investableAmount)}</strong></div>
                      <div className="mt-2 flex justify-between gap-3"><span className="text-slate-600">Lãi suất AI xác minh</span><strong>{selectedRate === null ? "Chưa xác minh" : selectedRate.toFixed(2) + "%/năm"}</strong></div>
                    </div>
                    {selectedComparison?.rate?.verified && <p className="text-xs leading-5 text-slate-500">Điều kiện: {selectedComparison.rate.conditions || "Xem chi tiết trong nguồn"} · Hiệu lực: {selectedComparison.rate.effectiveDate || "Không nêu"}.</p>}
                  </div>
                ) : <p className="mt-3 text-sm text-slate-500">Thêm ví ngân hàng để dùng mô phỏng.</p>}
              </div>

              <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-cyan-50 p-5 shadow-sm sm:p-6">
                <div className="text-sm font-semibold text-indigo-700">MÔ PHỎNG KẾT QUẢ</div>
                <h2 className="mt-2 text-lg font-bold text-slate-900">Tiền nhận khi đáo hạn</h2>
                {selectedRate !== null && selectedRate > 0 ? (
                  <>
                    <p className="mt-1 text-sm text-slate-500">Ước tính theo kết quả AI có nguồn cho {selectedBankWallet?.name}.</p>
                    <div className="mt-5 rounded-2xl border border-white bg-white/85 p-4">
                      <p className="text-xs font-medium text-slate-500">Tiền lãi dự kiến</p>
                      <p className="mt-1 text-3xl font-bold tracking-tight text-emerald-700">{currency(estimatedInterest)}</p>
                      <div className="my-4 h-px bg-slate-100" />
                      <div className="flex items-center justify-between text-sm"><span className="text-slate-500">Tiền gốc mô phỏng</span><strong>{currency(investableAmount)}</strong></div>
                      <div className="mt-2 flex items-center justify-between text-sm"><span className="text-slate-500">Tổng khi đáo hạn</span><strong className="text-indigo-700">{currency(estimatedMaturity)}</strong></div>
                    </div>
                    <p className="mt-3 text-xs leading-5 text-slate-500">Lãi đơn ước tính; không phải cam kết. Rút trước hạn có thể làm giảm lãi đáng kể.</p>
                  </>
                ) : <p className="mt-3 text-sm text-slate-500">Tra cứu lãi suất bằng AI để xem mô phỏng cho ngân hàng đã chọn.</p>}
                {investableAmount <= 0 && <p className="mt-3 rounded-xl bg-amber-100 p-3 text-xs leading-5 text-amber-900">Theo mức dự phòng hiện tại, chưa có khoản dư để mô phỏng gửi tiết kiệm.</p>}
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <div className="text-sm font-semibold text-indigo-700">AI PERSONAL FINANCE</div>
                <h2 className="mt-1 text-lg font-bold text-slate-900">Nhận xét kế hoạch bằng AI</h2>
                <p className="mt-1 text-sm text-slate-500">Chọn Gemini hoặc Groq. AI chỉ nhận số liệu tài chính tổng hợp, không gửi số tài khoản hay lịch sử giao dịch chi tiết.</p>
              </div>
              {aiModel && <span className="h-fit rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Đã trả lời: {aiModel}</span>}
            </div>
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Model đang chọn trong Giao dịch</p>
                <p className="mt-1 font-semibold text-slate-900">{aiProvider === "groq" ? "Groq · GPT-OSS 120B" : "Google · Gemini Flash"}</p>
                <p className="mt-1 text-xs text-slate-500">API Key và lựa chọn model được quản lý tập trung tại tab Cấu hình AI.</p>
              </div>
              <Link href="/transactions" className="inline-flex shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">Cấu hình AI tại Giao dịch ↗</Link>
            </div>
            <div className="mt-3 flex justify-end">
              <button onClick={() => void askGemini()} disabled={aiBusy || totalAssets <= 0 || !(aiProvider === "groq" ? groqKey.trim() : geminiKey.trim())} className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
                {aiBusy ? "AI đang phân tích..." : "Phân tích kế hoạch"}
              </button>
            </div>
            {aiError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{aiError}</p>}
            {aiAdvice && <div className="mt-4 whitespace-pre-wrap rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 text-sm leading-7 text-slate-700">{aiAdvice}</div>}
          </section>
        </>
      )}
    </div>
  );
}

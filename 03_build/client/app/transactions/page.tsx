"use client";

import React, { useEffect, useMemo, useState } from "react";
import { emitAppSignal } from "../../lib/app-signals";
import { fetchCachedJson } from "../../lib/reference-data-cache";

type Transaction = {
  _id: string;
  wallet_id: string;
  transfer_to_wallet_id?: string;
  category: string;
  amount: number;
  type: "Income" | "Expense" | "Transfer";
  description?: string;
  date: string;
};

type Wallet = { _id: string; name: string; type?: string; balance: number };
type Category = { _id: string; name: string; type: string; icon?: string };

const money = (value: number) => (Number(value) || 0).toLocaleString("vi-VN") + " ₫";
const dateValue = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("vi-VN");
};

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filterType, setFilterType] = useState<"all" | "Income" | "Expense" | "Transfer">("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");

  async function loadData(cursor?: string | null, signal?: AbortSignal) {
    const append = Boolean(cursor);
    try {
      if (append) setLoadingMore(true);
      else if (transactions.length === 0) setLoading(true);
      setError("");
      const params = new URLSearchParams({ paginated: "1", limit: "30", type: filterType, q: query.trim() });
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      if (cursor) params.set("cursor", cursor);
      const txRequest = fetch(`/api/transactions?${params.toString()}`, { cache: "no-store", signal });
      // Reference data is stable across filters; avoid reloading it on every search.
      const referenceRequests: Promise<[Wallet[], Category[]]> | null = !append && wallets.length === 0 && categories.length === 0
        ? Promise.all([
            fetchCachedJson<Wallet[]>("/api/wallets"),
            fetchCachedJson<Category[]>("/api/categories"),
          ])
        : null;
      const txRes = await txRequest;
      if (!txRes.ok) throw new Error("Không thể tải lịch sử giao dịch.");
      const txPage = await txRes.json();
      const items = Array.isArray(txPage?.items) ? txPage.items : [];
      setTransactions((current) => append ? [...current, ...items] : items);
      setNextCursor(txPage?.nextCursor || null);
      setHasMore(txPage?.hasMore === true);
      if (!append) {
        const userId = window.localStorage.getItem("finfuture_user_id");
        if (userId) {
          try {
            const cacheKey = `finfuture_transactions_cache_v1:${userId}:${params.toString()}`;
            window.localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), items, nextCursor: txPage?.nextCursor || null, hasMore: txPage?.hasMore === true }));
          } catch { /* Cache is optional; live history remains available. */ }
        }
      }
      if (referenceRequests) {
        void referenceRequests.then(([walletData, categoryData]) => {
          setWallets(Array.isArray(walletData) ? walletData : []);
          setCategories(Array.isArray(categoryData) ? categoryData : []);
        }).catch(() => {
          // Transaction history should not wait for optional reference data.
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "\u0110\u00e3 x\u1ea3y ra l\u1ed7i.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    let controller: AbortController | null = null;
    const params = new URLSearchParams({ paginated: "1", limit: "30", type: filterType, q: query.trim() });
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    const userId = window.localStorage.getItem("finfuture_user_id");
    if (userId) {
      try {
        const cacheKey = `finfuture_transactions_cache_v1:${userId}:${params.toString()}`;
        const cached = window.localStorage.getItem(cacheKey);
        if (cached) {
          const snapshot = JSON.parse(cached);
          const age = Date.now() - Number(snapshot.savedAt || 0);
          if (age >= 0 && age < 7 * 24 * 60 * 60 * 1000 && Array.isArray(snapshot.items)) {
            setTransactions(snapshot.items);
            setNextCursor(snapshot.nextCursor || null);
            setHasMore(snapshot.hasMore === true);
            setLoading(false);
          }
        }
      } catch { /* Ignore an invalid local snapshot and load from the server. */ }
    }
    const timer = window.setTimeout(() => {
      controller = new AbortController();
      void loadData(null, controller.signal);
    }, query ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [query, filterType, fromDate, toDate]);

  const filtered = transactions;

  const totals = useMemo(() => ({
    income: filtered.filter((tx) => tx.type === "Income").reduce((sum, tx) => sum + Number(tx.amount || 0), 0),
    expense: filtered.filter((tx) => tx.type === "Expense").reduce((sum, tx) => sum + Number(tx.amount || 0), 0),
  }), [filtered]);

  async function saveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setEditError("");
    const form = new FormData(event.currentTarget);
    const payload = {
      wallet_id: String(form.get("wallet_id") || ""),
      transfer_to_wallet_id: String(form.get("transfer_to_wallet_id") || ""),
      category: String(form.get("category") || ""),
      amount: Number(form.get("amount")),
      type: String(form.get("type") || "Expense"),
      description: String(form.get("description") || ""),
      date: String(form.get("date") || ""),
    };
    try {
      const response = await fetch(`/api/transactions/${editing._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Không thể cập nhật giao dịch.");
      emitAppSignal({ domain: "transaction", action: "updated", transactionId: editing._id });
      setEditing(null);
      await loadData();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Đã xảy ra lỗi.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteTransaction(id: string) {
    if (!window.confirm("Bạn có chắc muốn xóa giao dịch này?")) return;
    try {
      const response = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Không thể xóa giao dịch.");
      emitAppSignal({ domain: "transaction", action: "deleted", transactionId: id });
      setTransactions((current) => current.filter((tx) => tx._id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi.");
    }
  }

  const walletName = (id?: string) => wallets.find((wallet) => wallet._id === id)?.name || "Ví đã xóa";
  const today = new Date().toISOString().slice(0, 10);

  if (loading && transactions.length === 0) return <div className="mx-auto max-w-6xl animate-pulse space-y-4 px-4 py-8"><div className="h-8 w-40 rounded bg-gray-200" /><div className="h-24 rounded-2xl bg-gray-200" /><div className="h-64 rounded-2xl bg-gray-200" /></div>;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-blue-600">FINFUTURE / TÀI CHÍNH</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">Lịch sử giao dịch</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Tra cứu, lọc và quản lý các khoản thu chi đã ghi nhận</p>
        </div>
        <span className="rounded-full bg-gray-100 px-3 py-1.5 text-sm text-gray-600 dark:bg-slate-800 dark:text-gray-300">{transactions.length} giao dịch</span>
      </header>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <p className="text-xs text-gray-500 dark:text-gray-400">Tổng thu trong kết quả</p>
          <p className="mt-1 text-lg font-bold text-emerald-600">{money(totals.income)}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <p className="text-xs text-gray-500 dark:text-gray-400">Tổng chi trong kết quả</p>
          <p className="mt-1 text-lg font-bold text-rose-600">{money(totals.expense)}</p>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo mô tả, danh mục hoặc ví..." className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-900 outline-none focus:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
        <div className="flex flex-wrap gap-2">
          {([{ value: "all", label: "Tất cả" }, { value: "Income", label: "Thu nhập" }, { value: "Expense", label: "Chi tiêu" }, { value: "Transfer", label: "Chuyển tiền" }] as const).map((item) => (
            <button key={item.value} onClick={() => setFilterType(item.value)} className={`rounded-full px-3 py-2 text-xs font-semibold transition ${filterType === item.value ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-slate-800 dark:text-gray-300"}`}>{item.label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-gray-500 dark:text-gray-400">Từ ngày<input type="date" value={fromDate} max={toDate || today} onChange={(event) => setFromDate(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 bg-transparent p-2 text-sm text-gray-800 dark:border-slate-700 dark:text-white" /></label>
          <label className="text-xs text-gray-500 dark:text-gray-400">Đến ngày<input type="date" value={toDate} min={fromDate || undefined} max={today} onChange={(event) => setToDate(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 bg-transparent p-2 text-sm text-gray-800 dark:border-slate-700 dark:text-white" /></label>
        </div>
        {(query || fromDate || toDate || filterType !== "all") && <button onClick={() => { setQuery(""); setFromDate(""); setToDate(""); setFilterType("all"); }} className="text-xs font-medium text-blue-600">Xóa bộ lọc</button>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-slate-800">
          <h2 className="font-semibold text-gray-900 dark:text-white">Các giao dịch</h2>
          <span className="text-xs text-gray-500 dark:text-gray-400">{filtered.length} kết quả</span>
        </div>
        {filtered.length === 0 ? <div className="px-4 py-12 text-center text-sm text-gray-500 dark:text-gray-400">Không tìm thấy giao dịch phù hợp</div> : (
          <div className="divide-y divide-gray-100 dark:divide-slate-800">
            {filtered.map((tx) => {
              const isIncome = tx.type === "Income";
              const isTransfer = tx.type === "Transfer";
              return <article key={tx._id} className="flex items-start gap-3 px-4 py-4">
                <div className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-lg ${isIncome ? "bg-emerald-50 text-emerald-600" : isTransfer ? "bg-indigo-50 text-indigo-600" : "bg-rose-50 text-rose-600"}`}>{isIncome ? "↙" : isTransfer ? "⇄" : "↗"}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">{tx.description || tx.category || (isTransfer ? "Chuyển tiền" : "Giao dịch")}</p>
                    <p className={`whitespace-nowrap text-sm font-bold ${isIncome ? "text-emerald-600" : isTransfer ? "text-indigo-600" : "text-rose-600"}`}>{isIncome ? "+" : isTransfer ? "" : "−"}{money(tx.amount)}</p>
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{dateValue(tx.date)} · {isTransfer ? `${walletName(tx.wallet_id)} → ${walletName(tx.transfer_to_wallet_id)}` : `${tx.category || "Chưa phân loại"} · ${walletName(tx.wallet_id)}`}</p>
                  <div className="mt-2 flex gap-3">
                    <button onClick={() => { setEditing(tx); setEditError(""); }} className="text-xs font-semibold text-blue-600">Sửa</button>
                    <button onClick={() => void deleteTransaction(tx._id)} className="text-xs font-semibold text-rose-600">Xóa</button>
                  </div>
                </div>
              </article>;
            })}
          </div>
        )}
        {hasMore && <div className="border-t border-gray-100 p-4 text-center dark:border-slate-800"><button type="button" disabled={loadingMore} onClick={() => nextCursor && void loadData(nextCursor)} className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-blue-600 disabled:opacity-50 dark:border-slate-700">{loadingMore ? "?ang t?i..." : "T?i th?m giao d?ch"}</button></div>}
      </section>

      {editing && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditing(null); }}>
        <form onSubmit={saveEdit} className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900">
          <div className="flex items-center justify-between"><h2 className="text-lg font-bold text-gray-900 dark:text-white">Chỉnh sửa giao dịch</h2><button type="button" onClick={() => setEditing(null)} className="text-2xl text-gray-400">×</button></div>
          <label className="block text-sm text-gray-600 dark:text-gray-300">Loại giao dịch<select name="type" defaultValue={editing.type} onChange={(event) => { const next = event.target.value as Transaction["type"]; setEditing((current) => current ? { ...current, type: next } : current); }} className="mt-1 w-full rounded-lg border border-gray-200 bg-transparent p-3 dark:border-slate-700 dark:text-white"><option value="Expense">Chi tiêu</option><option value="Income">Thu nhập</option><option value="Transfer">Chuyển tiền</option></select></label>
          <label className="block text-sm text-gray-600 dark:text-gray-300">Ví nguồn<select name="wallet_id" defaultValue={editing.wallet_id} className="mt-1 w-full rounded-lg border border-gray-200 bg-transparent p-3 dark:border-slate-700 dark:text-white">{wallets.map((wallet) => <option key={wallet._id} value={wallet._id}>{wallet.name}</option>)}</select></label>
          {editing.type === "Transfer" ? <label className="block text-sm text-gray-600 dark:text-gray-300">Ví nhận<select name="transfer_to_wallet_id" defaultValue={editing.transfer_to_wallet_id || ""} className="mt-1 w-full rounded-lg border border-gray-200 bg-transparent p-3 dark:border-slate-700 dark:text-white"><option value="">Chọn ví nhận</option>{wallets.filter((wallet) => wallet._id !== editing.wallet_id).map((wallet) => <option key={wallet._id} value={wallet._id}>{wallet.name}</option>)}</select></label> : <label className="block text-sm text-gray-600 dark:text-gray-300">Danh mục<select name="category" defaultValue={editing.category} className="mt-1 w-full rounded-lg border border-gray-200 bg-transparent p-3 dark:border-slate-700 dark:text-white">{categories.filter((category) => category.type === editing.type).map((category) => <option key={category._id} value={category.name}>{category.icon} {category.name}</option>)}</select></label>}
          <label className="block text-sm text-gray-600 dark:text-gray-300">Số tiền<input name="amount" type="number" min="1" required defaultValue={editing.amount} className="mt-1 w-full rounded-lg border border-gray-200 bg-transparent p-3 dark:border-slate-700 dark:text-white" /></label>
          <label className="block text-sm text-gray-600 dark:text-gray-300">Mô tả<input name="description" defaultValue={editing.description || ""} className="mt-1 w-full rounded-lg border border-gray-200 bg-transparent p-3 dark:border-slate-700 dark:text-white" /></label>
          <label className="block text-sm text-gray-600 dark:text-gray-300">Ngày<input name="date" type="date" required defaultValue={new Date(editing.date).toISOString().slice(0, 10)} max={today} className="mt-1 w-full rounded-lg border border-gray-200 bg-transparent p-3 dark:border-slate-700 dark:text-white" /></label>
          {editError && <p className="text-sm text-rose-600">{editError}</p>}
          <div className="flex gap-2"><button type="button" onClick={() => setEditing(null)} className="flex-1 rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-600 dark:border-slate-700 dark:text-gray-300">Hủy</button><button disabled={saving} className="flex-1 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Đang lưu..." : "Lưu thay đổi"}</button></div>
        </form>
      </div>}
    </div>
  );
}

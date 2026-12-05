"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Range = "all" | "month" | "week";

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export default function ReportsPage() {
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<Range>("month");

  useEffect(() => {
    let cancelled = false;
    async function loadData() {
      try {
        setError(null);
        const response = await fetch("/api/transactions");
        if (!response.ok) throw new Error("Không thể tải giao dịch.");
        const data = await response.json();
        if (!cancelled) setTransactions(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Đã xảy ra lỗi.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadData();
    return () => { cancelled = true; };
  }, []);

  const filteredTransactions = useMemo(() => {
    const now = new Date();
    let start: Date | null = null;
    if (timeRange === "month") start = new Date(now.getFullYear(), now.getMonth(), 1);
    if (timeRange === "week") {
      const today = startOfDay(now);
      const dayFromMonday = (today.getDay() + 6) % 7;
      start = new Date(today);
      start.setDate(today.getDate() - dayFromMonday);
    }
    return transactions.filter((tx) => {
      const date = new Date(tx.date);
      return !Number.isNaN(date.getTime()) && (!start || date >= start) && date <= now;
    });
  }, [transactions, timeRange]);

  const incomeTransactions = filteredTransactions.filter((tx) => tx.type === "Income");
  const expenseTransactions = filteredTransactions.filter((tx) => tx.type === "Expense");
  const totalIncome = incomeTransactions.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const totalExpense = expenseTransactions.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const netBalance = totalIncome - totalExpense;

  const expenseByCategory = useMemo(() => {
    const groups = new Map<string, { _id: string; total: number; count: number }>();
    for (const tx of filteredTransactions) {
      if (tx.type !== "Expense") continue;
      const name = String(tx.category || "Chưa phân loại");
      const current = groups.get(name) || { _id: name, total: 0, count: 0 };
      current.total += Number(tx.amount || 0);
      current.count += 1;
      groups.set(name, current);
    }
    return [...groups.values()].sort((a, b) => b.total - a.total);
  }, [filteredTransactions]);
  const maxExpense = Math.max(1, ...expenseByCategory.map((item) => item.total));
  const periodLabel = timeRange === "month" ? "Tháng này" : timeRange === "week" ? "Tuần này" : "Toàn bộ thời gian";

  if (loading) {
    return <div className="max-w-7xl mx-auto px-4 py-6 space-y-6 animate-pulse"><div className="h-8 bg-gray-200 rounded w-1/3" /><div className="grid grid-cols-1 md:grid-cols-3 gap-6"><div className="h-36 bg-gray-200 rounded-xl" /><div className="h-36 bg-gray-200 rounded-xl" /><div className="h-36 bg-gray-200 rounded-xl" /></div></div>;
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div><h1 className="text-3xl font-bold text-gray-800">Báo cáo tài chính</h1><p className="text-gray-500">Phân tích thu nhập và chi tiêu theo thời gian</p></div>
        <div className="flex items-center gap-3">
          <select aria-label="Khoảng thời gian báo cáo" value={timeRange} onChange={(event) => setTimeRange(event.target.value as Range)} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm text-gray-700 shadow-sm">
            <option value="week">Tuần này</option><option value="month">Tháng này</option><option value="all">Toàn bộ</option>
          </select>
          <Link href="/" className="text-gray-600 hover:text-gray-800 text-sm font-medium">← Dashboard</Link>
        </div>
      </div>
      {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">{error}</div>}
      <p className="text-sm text-gray-500">Đang xem: <strong className="text-gray-700">{periodLabel}</strong> · {filteredTransactions.length} giao dịch</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100"><p className="text-gray-500 text-sm font-medium">Tổng thu nhập</p><p className="text-3xl font-bold text-green-600 mt-2">{totalIncome.toLocaleString("vi-VN")} ₫</p><p className="mt-3 text-sm text-gray-500">{incomeTransactions.length} giao dịch</p></div>
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100"><p className="text-gray-500 text-sm font-medium">Tổng chi tiêu</p><p className="text-3xl font-bold text-red-600 mt-2">{totalExpense.toLocaleString("vi-VN")} ₫</p><p className="mt-3 text-sm text-gray-500">{expenseTransactions.length} giao dịch</p></div>
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100"><p className="text-gray-500 text-sm font-medium">Dòng tiền ròng</p><p className={`text-3xl font-bold mt-2 ${netBalance >= 0 ? "text-blue-600" : "text-orange-600"}`}>{netBalance.toLocaleString("vi-VN")} ₫</p><p className="mt-3 text-sm text-gray-500">Tỷ lệ tiết kiệm: {totalIncome > 0 ? (netBalance / totalIncome * 100).toFixed(1) : "0.0"}%</p></div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <h2 className="text-lg font-bold text-gray-800 mb-6">Chi tiêu theo danh mục</h2>
          {expenseByCategory.length === 0 ? <div className="text-center py-12 text-gray-500">Chưa có dữ liệu chi tiêu trong kỳ này.</div> : <div className="space-y-6">{expenseByCategory.map((item) => <div key={item._id}><div className="flex justify-between items-center gap-3 mb-2"><div><span className="font-medium text-gray-700">{item._id}</span><span className="text-xs text-gray-500 ml-2">({item.count} lần)</span></div><div className="text-right whitespace-nowrap"><strong className="text-gray-800">{item.total.toLocaleString("vi-VN")} ₫</strong><span className="text-xs text-gray-500 ml-2">{totalExpense > 0 ? (item.total / totalExpense * 100).toFixed(1) : "0.0"}%</span></div></div><div className="h-3 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-indigo-500 rounded-full transition-all duration-500" style={{ width: `${item.total / maxExpense * 100}%` }} /></div></div>)}</div>}
        </section>
        <section className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <h2 className="text-lg font-bold text-gray-800 mb-6">Giao dịch trong kỳ</h2>
          <div className="space-y-3">
            {filteredTransactions.slice(0, 10).map((tx) => <div key={tx._id} className="flex items-center justify-between gap-3 p-3 bg-gray-50 rounded-lg"><div className="min-w-0"><p className="font-medium text-gray-800 truncate">{tx.category || "Giao dịch"}</p><p className="text-xs text-gray-500">{new Date(tx.date).toLocaleDateString("vi-VN")} · {tx.description || "Không có ghi chú"}</p></div><p className={`font-bold whitespace-nowrap ${tx.type === "Income" ? "text-green-600" : tx.type === "Transfer" ? "text-indigo-600" : "text-red-600"}`}>{tx.type === "Income" ? "+" : tx.type === "Transfer" ? "↔ " : "−"}{Number(tx.amount || 0).toLocaleString("vi-VN")} ₫</p></div>)}
            {filteredTransactions.length === 0 && <div className="text-center py-12 text-gray-500">Không có giao dịch trong khoảng thời gian này.</div>}
            {filteredTransactions.length > 10 && <Link href="/transactions" className="block text-center text-sm text-indigo-600 hover:underline pt-2">Xem tất cả giao dịch</Link>}
          </div>
        </section>
      </div>

      <section className="bg-indigo-900 text-white p-8 rounded-2xl shadow-xl">
        <h2 className="text-2xl font-bold mb-4">Gợi ý tài chính · {periodLabel}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white/10 p-4 rounded-xl border border-white/20"><h3 className="font-bold mb-2">💰 Tỷ lệ tiết kiệm</h3><p className="text-indigo-100 text-sm">Bạn giữ lại {totalIncome > 0 ? (netBalance / totalIncome * 100).toFixed(1) : "0.0"}% thu nhập trong kỳ. Mốc tham khảo thường dùng là 20%; hãy điều chỉnh theo mục tiêu và hoàn cảnh thực tế.</p></div>
          <div className="bg-white/10 p-4 rounded-xl border border-white/20"><h3 className="font-bold mb-2">📊 Khoản chi lớn nhất</h3><p className="text-indigo-100 text-sm">{expenseByCategory.length ? `“${expenseByCategory[0]._id}” là danh mục chi nhiều nhất với ${expenseByCategory[0].total.toLocaleString("vi-VN")} ₫.` : "Chưa có đủ dữ liệu để phân tích chi tiêu."}</p></div>
        </div>
      </section>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

type Range = "week" | "month" | "year" | "all";
type Report = {
  totalTransactions: number;
  income: { total: number; count: number };
  expense: { total: number; count: number };
  transfer: { total: number; count: number };
  net: number;
  savingsRate: number;
  expenseByCategory: { category: string; total: number; count: number }[];
  recentTransactions: { _id: string; amount: number; date: string; type: string; category: string; description?: string }[];
};
const money = (value: number) => `${(Number(value) || 0).toLocaleString("vi-VN")} ₫`;
const labels: Record<Range, string> = { week: "Tuần này", month: "Tháng này", year: "Năm nay", all: "Toàn bộ thời gian" };

export default function ReportsPage() {
  const [range, setRange] = useState<Range>("month");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const timezoneOffset = new Date().getTimezoneOffset();
        const response = await fetch(`/api/reports/summary?range=${range}&tzOffset=${timezoneOffset}`, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Không thể tải báo cáo.");
        if (active) setReport(data);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Đã xảy ra lỗi.");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [range]);

  const maxExpense = Math.max(1, ...(report?.expenseByCategory || []).map((item) => item.total));
  const net = report?.net || 0;

  return (
    <div className="report-page mx-auto max-w-7xl space-y-6 px-4 py-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-xs font-bold tracking-widest text-blue-600">FINFUTURE / PHÂN TÍCH</p><h1 className="mt-2 text-3xl font-bold text-gray-900 dark:text-white">Báo cáo tài chính</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Tổng hợp thu nhập, chi tiêu và dòng tiền</p></div>
        <div className="flex flex-wrap items-center gap-2"><select aria-label="Khoảng thời gian báo cáo" value={range} onChange={(event) => setRange(event.target.value as Range)} className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"><option value="week">Tuần này</option><option value="month">Tháng này</option><option value="year">Năm nay</option><option value="all">Toàn bộ</option></select><Link href="/" className="rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-600 dark:border-slate-700 dark:text-gray-300">← Dashboard</Link></div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{error}</div>}
      {loading && <div className="grid grid-cols-1 gap-4 md:grid-cols-3"><div className="h-32 animate-pulse rounded-2xl bg-gray-200 dark:bg-slate-800"/><div className="h-32 animate-pulse rounded-2xl bg-gray-200 dark:bg-slate-800"/><div className="h-32 animate-pulse rounded-2xl bg-gray-200 dark:bg-slate-800"/></div>}
      {!loading && report && <>
        <div className="flex items-center justify-between text-sm text-gray-500 dark:text-gray-400"><span>Đang xem: <strong className="text-gray-800 dark:text-gray-200">{labels[range]}</strong></span><span>{report.totalTransactions.toLocaleString("vi-VN")} giao dịch</span></div>
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <article className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"><p className="text-sm font-medium text-gray-500 dark:text-gray-400">Tổng thu nhập</p><p className="mt-3 break-words text-2xl font-bold text-emerald-600">{money(report.income.total)}</p><p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{report.income.count.toLocaleString("vi-VN")} giao dịch</p></article>
          <article className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"><p className="text-sm font-medium text-gray-500 dark:text-gray-400">Tổng chi tiêu</p><p className="mt-3 break-words text-2xl font-bold text-rose-600">{money(report.expense.total)}</p><p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{report.expense.count.toLocaleString("vi-VN")} giao dịch</p></article>
          <article className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"><p className="text-sm font-medium text-gray-500 dark:text-gray-400">Dòng tiền ròng</p><p className={`mt-3 break-words text-2xl font-bold ${net >= 0 ? "text-blue-600" : "text-orange-600"}`}>{money(net)}</p><p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Tỷ lệ tiết kiệm: {report.savingsRate.toFixed(1)}%</p></article>
        </section>

        <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <article className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"><h2 className="text-lg font-bold text-gray-900 dark:text-white">Chi tiêu theo danh mục</h2><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Tối đa 12 danh mục có chi tiêu cao nhất</p>
            {report.expenseByCategory.length === 0 ? <p className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">Chưa có dữ liệu chi tiêu trong kỳ này.</p> : <div className="mt-6 space-y-5">{report.expenseByCategory.map((item) => <div key={item.category}><div className="mb-2 flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-gray-800 dark:text-gray-200">{item.category}</p><p className="text-xs text-gray-500 dark:text-gray-400">{item.count} lần</p></div><div className="shrink-0 text-right"><p className="text-sm font-bold text-gray-900 dark:text-gray-100">{money(item.total)}</p><p className="text-xs text-gray-500 dark:text-gray-400">{report.expense.total > 0 ? (item.total / report.expense.total * 100).toFixed(1) : "0.0"}%</p></div></div><div className="h-2.5 overflow-hidden rounded-full bg-gray-100 dark:bg-slate-800"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${item.total / maxExpense * 100}%` }}/></div></div>)}</div>}
          </article>
          <article className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold text-gray-900 dark:text-white">Giao dịch gần đây</h2><Link href="/transactions" className="text-sm font-semibold text-blue-600">Xem lịch sử →</Link></div>
            {report.recentTransactions.length === 0 ? <p className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">Chưa có giao dịch.</p> : <div className="mt-4 divide-y divide-gray-100 dark:divide-slate-800">{report.recentTransactions.map((tx) => <div key={tx._id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-gray-800 dark:text-gray-200">{tx.description || tx.category || "Giao dịch"}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{new Date(tx.date).toLocaleDateString("vi-VN")} · {tx.category}</p></div><p className={`shrink-0 text-sm font-bold ${tx.type === "Income" ? "text-emerald-600" : tx.type === "Transfer" ? "text-indigo-600" : "text-rose-600"}`}>{tx.type === "Income" ? "+" : tx.type === "Transfer" ? "↔ " : "−"}{money(tx.amount)}</p></div>)}</div>}
          </article>
        </section>
        <section className="rounded-2xl border border-gray-100 bg-white p-5 dark:border-slate-700 dark:bg-slate-900"><h2 className="font-bold text-gray-900 dark:text-white">Tổng quan dòng tiền</h2><div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3"><div><p className="text-xs text-gray-500 dark:text-gray-400">Chuyển giữa các ví</p><p className="mt-1 font-bold text-indigo-600">{money(report.transfer.total)}</p><p className="text-xs text-gray-500 dark:text-gray-400">{report.transfer.count} giao dịch</p></div><div><p className="text-xs text-gray-500 dark:text-gray-400">Tỷ lệ tiết kiệm</p><p className="mt-1 font-bold text-gray-900 dark:text-white">{report.savingsRate.toFixed(1)}%</p><p className="text-xs text-gray-500 dark:text-gray-400">(Thu − Chi) / Thu</p></div><div><p className="text-xs text-gray-500 dark:text-gray-400">Số giao dịch</p><p className="mt-1 font-bold text-gray-900 dark:text-white">{report.totalTransactions.toLocaleString("vi-VN")}</p><p className="text-xs text-gray-500 dark:text-gray-400">Trong {labels[range].toLowerCase()}</p></div></div></section>
      </>}
    </div>
  );
}

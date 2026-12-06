"use client";
import { fetchCachedJson } from "../lib/reference-data-cache";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import QuickTransactionForm from "./components/QuickTransactionForm";
import DashboardManagementCards from "./components/DashboardManagementCards";
import { readDashboardCache, writeDashboardCache } from "../lib/dashboard-cache";
import { emitAppSignal } from "../lib/app-signals";

const FinanceCalendar = dynamic(() => import("./components/FinanceCalendar"), {
  loading: () => <div className="ff-calendar-loading" aria-live="polite">Đang tải lịch tài chính...</div>,
});

const money = (value: number) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(value || 0) + " ₫";

const monthLabel = (date: Date) =>
  date.toLocaleDateString("vi-VN", { month: "short" }).replace(".", "");

function Icon({ name }: { name: "wallet" | "up" | "down" | "plus" | "arrow" | "spark" }) {
  const paths: Record<string, React.ReactNode> = {
    wallet: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M3 10h18M16 15h2" /><path d="M7 6V4h11" /></>,
    up: <><path d="m5 12 7-7 7 7M12 5v14" /></>,
    down: <><path d="m5 12 7 7 7-7M12 19V5" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export default function Home() {
  const [wallets, setWallets] = useState<any[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<any[]>([]);
  const [dashboardSummary, setDashboardSummary] = useState<any | null>(null);
  const summaryRequestRef = useRef(0);
  const [categories, setCategories] = useState<any[]>([]);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [savings, setSavings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [deletingWalletId, setDeletingWalletId] = useState<string | null>(null);
  const [newWallet, setNewWallet] = useState({ name: "", type: "Cash", balance: "" });
  const [activeTab, setActiveTab] = useState<"overview" | "wallets" | "calendar">("overview");
  const [period, setPeriod] = useState<"month" | "3m" | "6m" | "year" | "all">("month");
  const [calendarRefreshToken, setCalendarRefreshToken] = useState(0);
  const [hideBalance, setHideBalance] = useState(false);
  const [showGettingStarted, setShowGettingStarted] = useState(true);
  const [advancedFeatures, setAdvancedFeatures] = useState(false);
  const [cacheReady, setCacheReady] = useState(false);

  async function refreshDashboardSummary(selectedPeriod = period) {
    const requestId = ++summaryRequestRef.current;
    const response = await fetch(`/api/dashboard/summary?period=${selectedPeriod}&tzOffset=${new Date().getTimezoneOffset()}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Không thể tải số liệu tổng quan.");
    const data = await response.json();
    if (requestId === summaryRequestRef.current) {
      setDashboardSummary(data);
      setRecentTransactions(Array.isArray(data.recentTransactions) ? data.recentTransactions : []);
    }
    return data;
  }

  useEffect(() => {
    setShowGettingStarted(window.localStorage.getItem("finfuture_onboarding_dismissed") !== "1");
    let active = true;
    const userId = window.localStorage.getItem("finfuture_user_id");
    const cacheKey = userId ? `finfuture_dashboard_cache_v1:${userId}` : null;
    let hasCache = false;

    // Show this account's last snapshot immediately while fresh data loads.
    if (cacheKey) {
      try {
        const cached = window.localStorage.getItem(cacheKey);
        if (cached) {
          const snapshot = JSON.parse(cached);
          const age = Date.now() - Number(snapshot.savedAt || 0);
          if (age >= 0 && age < 7 * 24 * 60 * 60 * 1000) {
            setWallets(Array.isArray(snapshot.wallets) ? snapshot.wallets : []);
            setRecentTransactions(Array.isArray(snapshot.recentTransactions) ? snapshot.recentTransactions : (Array.isArray(snapshot.transactions) ? snapshot.transactions.slice(0, 6) : []));
            if (snapshot.dashboardSummary) setDashboardSummary(snapshot.dashboardSummary);
            hasCache = true;
            setLoading(false);
          }
        }
      } catch {
        window.localStorage.removeItem(cacheKey);
      }
    }

    async function loadInitialData() {
      try {
        // IndexedDB is the durable per-account cache; localStorage remains the instant fallback.
        if (cacheKey && !hasCache) {
          try {
            const snapshot = await readDashboardCache(userId!);
            const age = Date.now() - Number(snapshot?.savedAt || 0);
            if (snapshot && age >= 0 && age < 7 * 24 * 60 * 60 * 1000 && active) {
              setWallets(Array.isArray(snapshot.wallets) ? snapshot.wallets : []);
              setRecentTransactions(Array.isArray(snapshot.recentTransactions) ? snapshot.recentTransactions : (Array.isArray(snapshot.transactions) ? snapshot.transactions.slice(0, 6) : []));
              if (snapshot.dashboardSummary) setDashboardSummary(snapshot.dashboardSummary);
              hasCache = true;
              setLoading(false);
            }
          } catch { /* IndexedDB may be unavailable; network remains authoritative. */ }
        }
        const [preferencesResponse, walletResponse, summaryData] = await Promise.all([
          fetch("/api/user/preferences", { cache: "no-store" }),
          fetchCachedJson<any[]>("/api/wallets").then((data) => ({ ok: true, json: async () => data })),
          refreshDashboardSummary(period)
        ]);
        const [preferences, walletData] = await Promise.all([
          preferencesResponse.ok ? preferencesResponse.json() : null,
          walletResponse.ok ? walletResponse.json() : []
        ]);
        if (!active) return;
        const enabled = preferences?.advancedFeatures === true;
        const safeWallets = Array.isArray(walletData) ? walletData : [];
        setAdvancedFeatures(enabled);
        setWallets(safeWallets);
        // Render the dashboard as soon as its core data is ready.
        // Secondary budget/category data can finish loading in the background.
        if (!hasCache) setLoading(false);

        if (cacheKey) {
          try {
            const snapshot = {
              savedAt: Date.now(),
              wallets: safeWallets.map((wallet: any) => ({
                _id: wallet._id, name: wallet.name, balance: wallet.balance,
                opening_balance: wallet.opening_balance, createdAt: wallet.createdAt
              })),
              dashboardSummary: summaryData,
              recentTransactions: Array.isArray(summaryData?.recentTransactions) ? summaryData.recentTransactions : []
            };
            window.localStorage.setItem(cacheKey, JSON.stringify(snapshot));
            if (userId) void writeDashboardCache(userId, snapshot).catch(() => {});
          } catch { /* Storage can be unavailable or full; live data still works. */ }
        }

        const [categoryResponse, savingsResponse] = await Promise.all([
          fetchCachedJson<any[]>("/api/categories").then((data) => ({ ok: true, json: async () => data })),
          fetch("/api/savings", { cache: "no-store" })
        ]);
        const [categoryData, savingsData] = await Promise.all([
          categoryResponse.ok ? categoryResponse.json() : [],
          savingsResponse.ok ? savingsResponse.json() : []
        ]);
        if (!active) return;
        setCategories(Array.isArray(categoryData) ? categoryData : []);
        setSavings(Array.isArray(savingsData) ? savingsData : []);

        if (enabled) {
          const budgetResponse = await fetch("/api/budgets", { cache: "no-store" });
          const budgetData = budgetResponse.ok ? await budgetResponse.json() : [];
          if (!active) return;
          setBudgets(Array.isArray(budgetData) ? budgetData : []);
        }
      } catch {
        if (active && !hasCache) setError("Không thể tải dữ liệu. Vui lòng thử lại.");
      } finally {
        if (active) {
          setCacheReady(true);
          if (!hasCache) setLoading(false);
        }
      }
    }
    void loadInitialData();
    return () => { active = false; };
  }, []);

  const initialPeriodEffectRef = useRef(true);
  useEffect(() => {
    if (initialPeriodEffectRef.current) {
      initialPeriodEffectRef.current = false;
      return;
    }
    void refreshDashboardSummary(period).catch((err) => {
      setError(err instanceof Error ? err.message : "Không thể cập nhật số liệu.");
    });
  }, [period]);

  useEffect(() => {
    if (!cacheReady) return;
    const userId = window.localStorage.getItem("finfuture_user_id");
    if (!userId) return;
    try {
      const snapshot = {
        savedAt: Date.now(),
        wallets: wallets.map((wallet: any) => ({
          _id: wallet._id, name: wallet.name, balance: wallet.balance,
          opening_balance: wallet.opening_balance, createdAt: wallet.createdAt
        })),
        dashboardSummary,
        recentTransactions
      };
      window.localStorage.setItem(`finfuture_dashboard_cache_v1:${userId}`, JSON.stringify(snapshot));
      void writeDashboardCache(userId, snapshot).catch(() => {});
    } catch { /* Storage can be unavailable or full; live data still works. */ }
  }, [cacheReady, wallets, dashboardSummary, recentTransactions]);

  function dismissGettingStarted() {
    window.localStorage.setItem("finfuture_onboarding_dismissed", "1");
    setShowGettingStarted(false);
  }



  async function fetchAllData() {
    try {
      setError(null);
      const responses = await Promise.all([
        fetch("/api/wallets"), fetch("/api/categories"), fetch("/api/budgets"), fetch("/api/savings")
      ]);
      if (responses.some((response) => !response.ok)) throw new Error("Không thể tải dữ liệu. Vui lòng tải lại trang.");
      const [walletData, categoryData, budgetData, savingsData] = await Promise.all(responses.map((response) => response.json()));
      setWallets(walletData);
      setCategories(categoryData);
      await refreshDashboardSummary(period);
      setBudgets(budgetData);
      setSavings(savingsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi.");
    } finally {
      setLoading(false);
    }
  }

  async function addWallet(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    try {
      const response = await fetch("/api/wallets", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newWallet.name, type: newWallet.type, balance: Number(newWallet.balance) || 0 })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể thêm ví.");
      emitAppSignal({ domain: "wallet", action: "created", walletId: data?._id });
      setWallets((current) => [...current, data]);
      setNewWallet({ name: "", type: "Cash", balance: "" });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Đã xảy ra lỗi.");
    }
  }

  async function deleteWallet(wallet: any) {
    if (!window.confirm(`Bạn có chắc muốn xoá ví "${wallet.name}"? Thao tác này không thể hoàn tác.`)) return;
    setSubmitError(null);
    setDeletingWalletId(wallet._id);
    try {
      const response = await fetch(`/api/wallets/${wallet._id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể xoá ví.");
      emitAppSignal({ domain: "wallet", action: "deleted", walletId: wallet._id });
      setWallets((current) => current.filter((item) => item._id !== wallet._id));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Không thể xoá ví.");
    } finally {
      setDeletingWalletId(null);
    }
  }

  const totalBalance = wallets.reduce((sum, wallet) => sum + Number(wallet.balance || 0), 0);
  const periodSummary = dashboardSummary?.periodSummary || {};
  const totalIncome = Number(periodSummary.income || 0);
  const totalExpense = Number(periodSummary.expense || 0);
  const netCashflow = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? Math.round((netCashflow / totalIncome) * 100) : 0;
  const topExpense = [...(periodSummary.expenseByCategory || [])]
    .sort((a: any, b: any) => Number(b.total || 0) - Number(a.total || 0))
    .map((item: any) => [item.category, Number(item.total || 0)] as [string, number])[0];
  const periodTransactionCount = Number(periodSummary.transactionCount || 0);
  const hasTransactions = Number(dashboardSummary?.allTimeCount || recentTransactions.length) > 0;

  const monthlyFlow = useMemo(() => {
    const now = new Date();
    const grouped = Array.isArray(dashboardSummary?.monthlyFlow) ? dashboardSummary.monthlyFlow : [];
    return Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
      const data = grouped.find((item: any) => Number(item.year) === date.getFullYear() && Number(item.month) === date.getMonth() + 1);
      return {
        label: monthLabel(date),
        income: Number(data?.income || 0),
        expense: Number(data?.expense || 0),
        current: date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear(),
      };
    });
  }, [dashboardSummary]);

  const assetHistory = useMemo(() => {
    const now = new Date();
    const grouped = Array.isArray(dashboardSummary?.monthlyFlow) ? dashboardSummary.monthlyFlow : [];
    let cumulativeFlow = Number(dashboardSummary?.assetBaseFlow || 0);
    return Array.from({ length: 6 }, (_, index) => {
      const monthStart = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
      const monthData = grouped.find((item: any) => Number(item.year) === monthStart.getFullYear() && Number(item.month) === monthStart.getMonth() + 1);
      cumulativeFlow += Number(monthData?.income || 0) - Number(monthData?.expense || 0);
      const cutoff = index === 5 ? now : new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0, 23, 59, 59, 999);
      const eligibleWallets = wallets.filter((wallet) => !wallet.createdAt || new Date(wallet.createdAt) <= cutoff);
      const openingTotal = eligibleWallets.reduce((sum, wallet) => sum + Number(wallet.opening_balance ?? wallet.balance ?? 0), 0);
      const value = index === 5 ? totalBalance : openingTotal + cumulativeFlow;
      return { label: monthLabel(monthStart), value: Math.max(0, value), current: index === 5 };
    });
  }, [wallets, dashboardSummary, totalBalance]);
  const assetChartMax = Math.max(1, ...assetHistory.map((point) => point.value));
  const chartMax = Math.max(1, ...monthlyFlow.flatMap((month) => [month.income, month.expense]));
  const activeBudgets = budgets.filter((budget) => {
    const start = new Date(budget.start_date);
    const end = new Date(budget.end_date);
    end.setHours(23, 59, 59, 999);
    const now = new Date();
    return start <= now && end >= now;
  }).slice(0, 4);

  function handleQuickTransactionSaved(transaction: any, walletId: string, amount: number, type: string) {
    setRecentTransactions((current) => [transaction, ...current].slice(0, 6));
    setCalendarRefreshToken((current) => current + 1);
    setWallets((current) => current.map((wallet) => String(wallet._id) === String(walletId)
      ? { ...wallet, balance: (Number(wallet.balance) || 0) + (type === "Income" ? amount : -amount) }
      : wallet));
    void refreshDashboardSummary(period).catch(() => {});
  }

  function handleQuickTransactionBatchUndone(batchId: string, walletId: string, net: number) {
    setRecentTransactions((current) => current.filter((transaction) => transaction.batch_id !== batchId));
    setCalendarRefreshToken((current) => current + 1);
    setWallets((current) => current.map((wallet) => String(wallet._id) === String(walletId)
      ? { ...wallet, balance: (Number(wallet.balance) || 0) - net }
      : wallet));
    void refreshDashboardSummary(period).catch(() => {});
  }

  if (loading) {
    return <div className="dashboard-loading"><div className="loading-line" /><div className="loading-grid"><i /><i /><i /></div><i className="loading-panel" /></div>;
  }

  return (
    <main className="ff-dashboard">
      {error && <div className="ff-error">{error}</div>}
      <QuickTransactionForm wallets={wallets} monthTotals={dashboardSummary?.quickMonthTotals || { income: 0, expense: 0 }} onSaved={handleQuickTransactionSaved} onBatchUndone={handleQuickTransactionBatchUndone} />

      <section className="ff-projected-net-card">
        <div><span className="ff-card-kicker">DỰ BÁO TÀI SẢN</span><h2>Số dư ròng dự kiến</h2><p>Tiền gốc đã nằm trong số dư ví; dự báo cộng thêm phần lãi dự kiến khi khoản tiết kiệm đáo hạn</p></div>
        <strong>{hideBalance ? "••••••••" : money(totalBalance + savings.filter((item) => new Date(item.maturity_date) >= new Date()).reduce((sum, item) => sum + Math.max(0, Number(item.maturity_amount || 0) - Number(item.principal || 0)), 0))}</strong>
        <small>{savings.length ? `${savings.length} khoản tiết kiệm đang theo dõi` : "Tạo khoản tiết kiệm để xem dự báo khi đáo hạn"}</small>
      </section>

      <DashboardManagementCards
        wallets={wallets}
        categories={categories}
        savings={savings}
        onWalletsChange={setWallets}
        onCategoriesChange={setCategories}
        onSavingsChange={setSavings}
      />

      {advancedFeatures ? <>
      {showGettingStarted && (
        <section className="ff-start-panel" aria-labelledby="ff-start-title">
          <div className="ff-start-top">
            <div>
              <span className="ff-start-kicker">BẮT ĐẦU CÙNG FINFUTURE</span>
              <h2 id="ff-start-title">Thiết lập tài chính của bạn trong 3 bước</h2>
              <p>Không cần kiến thức chuyên môn. Hãy bắt đầu từ những việc đơn giản nhất.</p>
            </div>
            <button type="button" className="ff-start-dismiss" onClick={dismissGettingStarted} aria-label="Đóng hướng dẫn">×</button>
          </div>
          <div className="ff-start-steps">
            <button type="button" className={wallets.length ? "ff-start-step completed" : "ff-start-step"} onClick={() => setActiveTab("wallets")}>
              <span className="ff-step-number">{wallets.length ? "✓" : "1"}</span>
              <span><strong>{wallets.length ? "Bạn đã tạo ví" : "Tạo ví đầu tiên"}</strong><small>Ví tiền mặt, ngân hàng hoặc ví điện tử</small></span>
              <span className="ff-step-arrow">›</span>
            </button>
            <Link href="#quick-transaction" className={hasTransactions ? "ff-start-step completed" : "ff-start-step"}>
              <span className="ff-step-number">{hasTransactions ? "✓" : "2"}</span>
              <span><strong>{hasTransactions ? "Đã có giao dịch" : "Ghi giao dịch đầu tiên"}</strong><small>Thêm một khoản thu nhập hoặc chi tiêu</small></span>
              <span className="ff-step-arrow">›</span>
            </Link>
            <Link href="/budgets" className="ff-start-step">
              <span className="ff-step-number">3</span>
              <span><strong>Lập ngân sách (không bắt buộc)</strong><small>Đặt giới hạn chi tiêu để dễ kiểm soát</small></span>
              <span className="ff-step-arrow">›</span>
            </Link>
          </div>
          <div className="ff-start-footer"><span>✦ Mẹo: Bạn có thể hỏi Trợ lý AI bất cứ khi nào cần giải thích.</span><Link href="/assistant">Khám phá AI <Icon name="arrow" /></Link></div>
        </section>
      )}

      <section className="ff-hero-grid">
        <div className="ff-balance-card">
          <div className="ff-balance-top">
            <div><span className="ff-card-kicker">TỔNG TÀI SẢN HIỆN CÓ</span><span className="ff-balance-caption">Số dư từ tất cả ví của bạn</span></div>
            <span className="ff-balance-icon"><Icon name="wallet" /></span>
          </div>
          <div className="ff-balance-value">{hideBalance ? "••••••••" : money(totalBalance)}</div>
          <button type="button" className="ff-balance-visibility" onClick={() => setHideBalance((value) => !value)} aria-label={hideBalance ? "Hiện số dư" : "Ẩn số dư"}>{hideBalance ? "Hiện số dư" : "Ẩn số dư"}</button>
          <div className="ff-balance-bottom">
            <span><span className="ff-white-dot" /> {wallets.length} ví đang quản lý</span>
            <Link href="/?tab=wallets" onClick={(event) => { event.preventDefault(); setActiveTab("wallets"); }}>Quản lý ví <Icon name="arrow" /></Link>
          </div>
          <div className="ff-orb ff-orb-one" /><div className="ff-orb ff-orb-two" />
        </div>


      </section>

      <section className="ff-month-strip">
        <div><span className="ff-month-title">Phân tích dòng tiền</span><span className="ff-month-subtitle">Số liệu theo khoảng thời gian</span></div>
        <div className="ff-period-control" role="group" aria-label="Lọc khoảng thời gian">
          {[["month", "Tháng này"], ["3m", "3 tháng"], ["6m", "6 tháng"], ["year", "Năm nay"], ["all", "Tất cả"]].map(([value, label]) => <button type="button" key={value} className={period === value ? "active" : ""} onClick={() => setPeriod(value as typeof period)}>{label}</button>)}
        </div>
        <div className="ff-month-metrics">
          <div><span>Thu vào</span><strong className="income-text">+{money(totalIncome)}</strong></div>
          <div><span>Chi ra</span><strong className="expense-text">−{money(totalExpense)}</strong></div>
          <div><span>Chênh lệch</span><strong className={netCashflow >= 0 ? "income-text" : "expense-text"}>{money(netCashflow)}</strong></div>
        </div>
      </section>

      <section className="ff-insight-grid">
        <article className="ff-insight-card"><span className="ff-insight-icon">✦</span><div><small>TỶ LỆ TIẾT KIỆM</small><strong className={savingsRate >= 0 ? "income-text" : "expense-text"}>{totalIncome > 0 ? `${savingsRate}%` : "—"}</strong><p>{totalIncome > 0 ? (savingsRate >= 20 ? "Bạn đang giữ lại một phần thu nhập tốt." : savingsRate >= 0 ? "Có thể tối ưu thêm khoản chi." : "Chi tiêu đang vượt thu nhập.") : "Chưa có thu nhập trong kỳ này."}</p></div></article>
        <article className="ff-insight-card"><span className="ff-insight-icon warm">◎</span><div><small>DANH MỤC CHI NHIỀU NHẤT</small><strong>{topExpense ? topExpense[0] : "Chưa có dữ liệu"}</strong><p>{topExpense ? `${money(topExpense[1])} trong kỳ đã chọn` : "Ghi nhận chi tiêu để xem phân tích."}</p></div></article>
        <article className="ff-insight-card"><span className="ff-insight-icon blue">↗</span><div><small>SỐ GIAO DỊCH TRONG KỲ</small><strong>{periodTransactionCount}</strong><p>Không tính chuyển ví vào thu nhập hoặc chi tiêu.</p></div></article>
      </section>

      <section className="ff-panel ff-asset-panel">
        <div className="ff-panel-heading">
          <div><h2>Tăng trưởng tài sản</h2><p>Ước tính số dư cuối mỗi tháng từ số dư ban đầu và giao dịch đã ghi nhận</p></div>
          <span className="ff-chart-badge">6 THÁNG</span>
        </div>
        <div className="ff-asset-summary">
          <strong>{hideBalance ? "••••••••" : money(totalBalance)}</strong>
          <span>Tổng tài sản hiện tại</span>
        </div>
        <div className="ff-asset-chart" role="img" aria-label="Biểu đồ tổng tài sản trong sáu tháng gần nhất">
          {assetHistory.map((point, index) => (
            <div className={`ff-asset-column ${point.current ? "is-current" : ""}`} key={`${point.label}-asset-${index}`}>
              <div className="ff-asset-bar-area">
                <div className="ff-asset-bar" style={{ height: `${Math.max(point.value > 0 ? 3 : 0, point.value / assetChartMax * 100)}%` }} title={`${point.label}: ${money(point.value)}`} />
              </div>
              <span>{point.label}</span>
              <small>{hideBalance ? "••••" : money(point.value).replace(" ₫", "")}</small>
            </div>
          ))}
        </div>
        <p className="ff-asset-note">Các tháng trước được dựng lại từ số dư ban đầu của ví và giao dịch thu/chi. Chuyển ví không làm thay đổi tổng tài sản.</p>
      </section>

      <section className="ff-content-grid">
        <div className="ff-panel ff-chart-panel">
          <div className="ff-panel-heading">
            <div><h2>Biểu đồ dòng tiền</h2><p>So sánh thu nhập và chi tiêu trong 6 tháng gần nhất</p></div>
            <span className="ff-chart-badge">6 THÁNG</span>
          </div>
          <div className="ff-chart-legend"><span><i className="legend-income" /> Thu nhập</span><span><i className="legend-expense" /> Chi tiêu</span></div>
          <div className="ff-chart">
            <div className="ff-chart-y"><span>{money(chartMax).replace(" ₫", "")}</span><span>{money(chartMax / 2).replace(" ₫", "")}</span><span>0</span></div>
            <div className="ff-chart-main">
              <div className="ff-chart-gridline line-top" /><div className="ff-chart-gridline line-mid" /><div className="ff-chart-gridline line-bottom" />
              <div className="ff-bars">
                {monthlyFlow.map((month, index) => (
                  <div className={`ff-month-column ${month.current ? "is-current" : ""}`} key={`${month.label}-${index}`}>
                    <div className="ff-bar-pair">
                      <div className="ff-bar income-bar" style={{ height: `${Math.max(month.income > 0 ? 3 : 0, month.income / chartMax * 100)}%` }} title={`Thu: ${money(month.income)}`} />
                      <div className="ff-bar expense-bar" style={{ height: `${Math.max(month.expense > 0 ? 3 : 0, month.expense / chartMax * 100)}%` }} title={`Chi: ${money(month.expense)}`} />
                    </div>
                    <span className="ff-month-label">{month.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          {!hasTransactions && <div className="ff-chart-empty">Biểu đồ sẽ hiển thị khi bạn có giao dịch đầu tiên.</div>}
        </div>

        <div className="ff-panel ff-net-panel">
          <div className="ff-panel-heading"><div><h2>Tổng quan dòng tiền</h2><p>Lũy kế toàn bộ giao dịch</p></div><span className="ff-net-icon"><Icon name="spark" /></span></div>
          <div className="ff-net-number">{netCashflow < 0 ? "−" : "+"}{money(Math.abs(netCashflow))}</div>
          <span className="ff-net-caption">Thu nhập trừ chi tiêu</span>
          <div className="ff-net-track"><div className="ff-net-income" style={{ width: `${totalIncome + totalExpense > 0 ? totalIncome / (totalIncome + totalExpense) * 100 : 0}%` }} /></div>
          <div className="ff-net-legend"><span><i className="legend-income" /> Thu nhập <b>{totalIncome + totalExpense > 0 ? Math.round(totalIncome / (totalIncome + totalExpense) * 100) : 0}%</b></span><span><i className="legend-expense" /> Chi tiêu <b>{totalIncome + totalExpense > 0 ? Math.round(totalExpense / (totalIncome + totalExpense) * 100) : 0}%</b></span></div>
          <Link href="/reports" className="ff-text-link">Xem báo cáo chi tiết <Icon name="arrow" /></Link>
        </div>
      </section>

      <section className="ff-panel ff-activity-panel">
        <div className="ff-tabs-header">
          <div className="ff-tabs" role="tablist" aria-label="Nội dung tổng quan">
            <button role="tab" aria-selected={activeTab === "overview"} className={activeTab === "overview" ? "active" : ""} onClick={() => setActiveTab("overview")}>Hoạt động gần đây</button>
            <button role="tab" aria-selected={activeTab === "wallets"} className={activeTab === "wallets" ? "active" : ""} onClick={() => setActiveTab("wallets")}>Ví của tôi ({wallets.length})</button>
            <button role="tab" aria-selected={activeTab === "calendar"} className={activeTab === "calendar" ? "active" : ""} onClick={() => setActiveTab("calendar")}>Lịch tài chính</button>
          </div>
          {activeTab === "overview" && <Link href="/transactions" className="ff-text-link">Xem tất cả <Icon name="arrow" /></Link>}
        </div>

        {activeTab === "calendar" && <FinanceCalendar refreshToken={calendarRefreshToken} />}

        {activeTab === "overview" && (
          <div className="ff-activity-content">
            <div className="ff-table-wrap">
              {recentTransactions.length === 0 ? <div className="ff-empty"><span>🧾</span><strong>Chưa có giao dịch nào</strong><p>Bắt đầu ghi lại thu nhập và chi tiêu để xem bức tranh tài chính của bạn.</p><Link href="#quick-transaction" className="ff-primary-action">Thêm giao dịch đầu tiên <Icon name="arrow" /></Link></div> : (
                <table className="ff-table"><thead><tr><th>GIAO DỊCH</th><th>NGÀY</th><th>LOẠI</th><th className="amount-cell">SỐ TIỀN</th></tr></thead><tbody>
                  {recentTransactions.map((tx) => <tr key={tx._id}><td><div className="ff-transaction-name"><span className={`ff-transaction-icon ${tx.type === "Income" ? "income" : "expense"}`}><Icon name={tx.type === "Income" ? "up" : "down"} /></span><span><strong>{tx.category || "Giao dịch"}</strong><small>{tx.description || "Không có ghi chú"}</small></span></div></td><td>{new Date(tx.date).toLocaleDateString("vi-VN")}</td><td><span className={`ff-type-pill ${tx.type === "Income" ? "income" : tx.type === "Transfer" ? "transfer" : "expense"}`}>{tx.type === "Income" ? "Thu nhập" : tx.type === "Transfer" ? "Chuyển tiền" : "Chi tiêu"}</span></td><td className={`amount-cell ${tx.type === "Income" ? "income-text" : tx.type === "Transfer" ? "text-indigo-600" : "expense-text"}`}>{tx.type === "Income" ? "+" : tx.type === "Transfer" ? "↔ " : "−"}{money(Number(tx.amount || 0))}</td></tr>)}
                </tbody></table>
              )}
            </div>
            {activeBudgets.length > 0 && <aside className="ff-budget-aside"><div className="ff-budget-title"><h3>Ngân sách đang theo dõi</h3><Link href="/budgets">Quản lý</Link></div>{activeBudgets.map((budget) => {
              const category = categories.find((item) => item._id === budget.category_id);
              const spent = Number(budget.spent || 0);
              const percent = budget.amount > 0 ? spent / budget.amount * 100 : 0;
              return <div className="ff-budget-row" key={budget._id}><div><strong>{category?.name || "Danh mục"}</strong><span>{money(spent)} / {money(budget.amount)}</span></div><div className="ff-budget-track"><i className={percent >= 100 ? "over" : percent >= 80 ? "warning" : ""} style={{ width: `${Math.min(percent, 100)}%` }} /></div><small>{percent.toFixed(0)}% đã sử dụng</small></div>;
            })}</aside>}
          </div>
        )}

        {activeTab === "wallets" && <div className="ff-wallet-area">
          {wallets.length === 0 ? <div className="ff-empty"><span>👛</span><strong>Bạn chưa có ví nào</strong><p>Tạo ví đầu tiên để bắt đầu quản lý số dư.</p></div> : <div className="ff-wallet-grid">{wallets.map((wallet) => <article className="ff-wallet-card" key={wallet._id}><div className="ff-wallet-card-top"><span className="ff-wallet-symbol"><Icon name="wallet" /></span><span>{wallet.type}</span></div><strong>{wallet.name}</strong><p>{money(Number(wallet.balance || 0))}</p><button type="button" onClick={() => void deleteWallet(wallet)} disabled={deletingWalletId === wallet._id}>{deletingWalletId === wallet._id ? "Đang xoá..." : "Xoá ví"}</button></article>)}</div>}
          <form onSubmit={addWallet} className="ff-add-wallet"><h3>Thêm ví mới</h3><div className="ff-form-grid"><input value={newWallet.name} onChange={(e) => setNewWallet({ ...newWallet, name: e.target.value })} placeholder="Tên ví (ví dụ: Tiền mặt)" required /><select value={newWallet.type} onChange={(e) => setNewWallet({ ...newWallet, type: e.target.value })}><option value="Cash">Tiền mặt</option><option value="Bank">Ngân hàng</option><option value="E-wallet">Ví điện tử</option></select><input type="number" min="0" value={newWallet.balance} onChange={(e) => setNewWallet({ ...newWallet, balance: e.target.value })} placeholder="Số dư ban đầu" /><button type="submit" disabled={!newWallet.name.trim()}>Lưu ví</button></div>{submitError && <p className="ff-form-error">{submitError}</p>}</form>
        </div>}

      </section>

      </> : <>
        <div className="ff-basic-tabs" role="tablist" aria-label="Chế độ xem cơ bản">
          <button type="button" role="tab" aria-selected={activeTab === "overview"} className={activeTab === "overview" ? "active" : ""} onClick={() => setActiveTab("overview")}>Tổng quan</button>
          <button type="button" role="tab" aria-selected={activeTab === "calendar"} className={activeTab === "calendar" ? "active" : ""} onClick={() => setActiveTab("calendar")}>Lịch tài chính</button>
        </div>
        {activeTab === "calendar" ? <FinanceCalendar refreshToken={calendarRefreshToken} /> : <>
        <section className="ff-basic-summary-grid" aria-label="Tổng tài sản, tiền vào và tiền ra">
          <article className="ff-basic-stat assets"><div className="ff-basic-stat-top"><span className="ff-basic-stat-icon">◈</span><span>HIỆN TẠI</span></div><span className="ff-basic-stat-label">Tổng tài sản</span><strong>{hideBalance ? "••••••••" : money(totalBalance)}</strong><small>Số dư của {wallets.length} ví đang có</small></article>
          <article className="ff-basic-stat income"><div className="ff-basic-stat-top"><span className="ff-basic-stat-icon">↙</span><span>THÁNG NÀY</span></div><span className="ff-basic-stat-label">Tiền vào</span><strong>{money(Number(dashboardSummary?.quickMonthTotals?.income || 0))}</strong><small>Tổng thu nhập đã ghi nhận</small></article>
          <article className="ff-basic-stat expense"><div className="ff-basic-stat-top"><span className="ff-basic-stat-icon">↗</span><span>THÁNG NÀY</span></div><span className="ff-basic-stat-label">Tiền ra</span><strong>{money(Number(dashboardSummary?.quickMonthTotals?.expense || 0))}</strong><small>Tổng chi tiêu đã ghi nhận</small></article>
        </section>
        </>}
      </>}
      {advancedFeatures && <footer className="ff-footer"><span>FinFuture</span><span>Quản lý tốt hôm nay, vững vàng ngày mai.</span><Link href="/investments"><Icon name="spark" /> Trợ lý AI đầu tư</Link></footer>}
    </main>
  );
}

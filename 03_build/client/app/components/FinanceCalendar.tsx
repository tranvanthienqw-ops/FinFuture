"use client";

import { useEffect, useMemo, useState } from "react";

type Transaction = {
  _id: string;
  amount: number;
  date: string;
  type: string;
  category?: string;
  description?: string;
};

const money = (value: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(value || 0) + " ₫";
const compactMoney = (value: number) => {
  const amount = Math.abs(value || 0);
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return String(amount);
};
const dateKey = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");

export default function FinanceCalendar({ refreshToken = 0 }: { refreshToken?: number }) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date()));
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
    fetch(`/api/dashboard/calendar?month=${monthKey}&tzOffset=${new Date().getTimezoneOffset()}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Không thể tải dữ liệu tháng này.");
        return response.json();
      })
      .then((data) => {
        if (active) setTransactions(Array.isArray(data) ? data : []);
      })
      .catch((error) => {
        if (active) {
          setTransactions([]);
          setLoadError(error instanceof Error ? error.message : "Không thể tải dữ liệu lịch.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [month, refreshToken]);

  const todayKey = dateKey(new Date());
  const monthTransactions = useMemo(() => transactions.filter((tx) => {
    const date = new Date(tx.date);
    return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth() && (tx.type === "Income" || tx.type === "Expense");
  }), [transactions, month]);

  const totals = useMemo(() => {
    const income = monthTransactions.filter((tx) => tx.type === "Income").reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    const expense = monthTransactions.filter((tx) => tx.type === "Expense").reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    return { income, expense, net: income - expense };
  }, [monthTransactions]);

  const daily = useMemo(() => {
    const result: Record<string, { income: number; expense: number; count: number }> = {};
    monthTransactions.forEach((tx) => {
      const key = dateKey(new Date(tx.date));
      result[key] ||= { income: 0, expense: 0, count: 0 };
      if (tx.type === "Income") result[key].income += Number(tx.amount || 0);
      if (tx.type === "Expense") result[key].expense += Number(tx.amount || 0);
      result[key].count += 1;
    });
    return result;
  }, [monthTransactions]);

  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first);
    start.setDate(first.getDate() - offset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date;
    });
  }, [month]);

  const selectedTransactions = useMemo(() => transactions.filter((tx) => dateKey(new Date(tx.date)) === selectedDate && (tx.type === "Income" || tx.type === "Expense")), [transactions, selectedDate]);

  function changeMonth(delta: number) {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  return (
    <section className="ff-calendar-panel" aria-label="Lịch tài chính theo tháng" aria-busy={loading}>
      <div className="ff-calendar-heading">
        <div>
          <span className="ff-calendar-kicker">DÒNG TIỀN THEO NGÀY</span>
          <h2>Lịch tài chính</h2>
          <p>Chọn một ngày để xem các khoản thu và chi đã ghi nhận.</p>
        </div>
        <div className="ff-calendar-month-nav">
          <button type="button" onClick={() => changeMonth(-1)} aria-label="Tháng trước">‹</button>
          <strong>{month.toLocaleDateString("vi-VN", { month: "long", year: "numeric" })}</strong>
          <button type="button" onClick={() => changeMonth(1)} aria-label="Tháng sau">›</button>
          <button type="button" className="ff-calendar-today" onClick={() => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setSelectedDate(dateKey(now)); }}>Hôm nay</button>
        </div>
      </div>

      {loadError && <p className="ff-calendar-empty" role="alert">{loadError}</p>}
      <div className="ff-calendar-summary">
        <div><span>Tiền vào tháng</span><strong className="income-text">+{money(totals.income)}</strong></div>
        <div><span>Tiền ra tháng</span><strong className="expense-text">−{money(totals.expense)}</strong></div>
        <div><span>Dòng tiền ròng</span><strong className={totals.net >= 0 ? "income-text" : "expense-text"}>{totals.net < 0 ? "−" : "+"}{money(Math.abs(totals.net))}</strong></div>
        <div><span>Giao dịch</span><strong>{loading ? "…" : monthTransactions.length}</strong></div>
      </div>

      <div className="ff-calendar-weekdays" aria-hidden="true">
        {["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"].map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="ff-calendar-grid">
        {days.map((date) => {
          const key = dateKey(date);
          const info = daily[key];
          const inMonth = date.getMonth() === month.getMonth();
          return (
            <button type="button" key={key} onClick={() => setSelectedDate(key)} className={`ff-calendar-day ${inMonth ? "" : "outside"} ${key === todayKey ? "today" : ""} ${key === selectedDate ? "selected" : ""}`}>
              <span className="ff-calendar-day-number">{date.getDate()}</span>
              {info && <span className="ff-calendar-day-values">
                {info.income > 0 && <small className="income-text" title={`Thu: ${money(info.income)}`}>+{compactMoney(info.income)}</small>}
                {info.expense > 0 && <small className="expense-text" title={`Chi: ${money(info.expense)}`}>−{compactMoney(info.expense)}</small>}
                <em>{info.count} GD</em>
              </span>}
            </button>
          );
        })}
      </div>
      <div className="ff-calendar-legend"><span><i className="legend-income" /> Tiền vào</span><span><i className="legend-expense" /> Tiền ra</span><span>Chuyển ví không tính vào thu/chi</span></div>

      <div className="ff-calendar-details">
        <div className="ff-calendar-details-heading"><h3>Giao dịch ngày {new Date(selectedDate + "T12:00:00").toLocaleDateString("vi-VN")}</h3><strong>{loading ? "…" : `${selectedTransactions.length} giao dịch`}</strong></div>
        {loading ? <p className="ff-calendar-empty">Đang tải dữ liệu tháng...</p> : selectedTransactions.length === 0 ? <p className="ff-calendar-empty">Không có giao dịch thu hoặc chi trong ngày này.</p> : selectedTransactions.map((tx) => (
          <div className="ff-calendar-transaction" key={tx._id}>
            <div><strong>{tx.category || "Giao dịch"}</strong><small>{tx.description || "Không có ghi chú"}</small></div>
            <strong className={tx.type === "Income" ? "income-text" : "expense-text"}>{tx.type === "Income" ? "+" : "−"}{money(Number(tx.amount || 0))}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

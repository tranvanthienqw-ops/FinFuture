"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createEmptyBudgetForm() {
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  return {
    category_id: "",
    wallet_id: "",
    amount: "",
    period: "Monthly",
    start_date: toDateInputValue(firstDay),
    end_date: toDateInputValue(lastDay)
  };
}

export default function BudgetsPage() {
  const [budgets, setBudgets] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [wallets, setWallets] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingBudget, setEditingBudget] = useState<any | null>(null);
  const [form, setForm] = useState(createEmptyBudgetForm);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setError(null);
      const [budgetsRes, categoriesRes, walletsRes, transactionsRes] = await Promise.all([
        fetch(`/api/budgets`, {  }),
        fetch(`/api/categories`, {  }),
        fetch(`/api/wallets`, {  }),
        fetch(`/api/transactions`, {  })
      ]);

      if (!budgetsRes.ok) throw new Error('Failed to load budgets');
      if (!categoriesRes.ok) throw new Error('Failed to load categories');
      if (!walletsRes.ok) throw new Error('Failed to load wallets');
      if (!transactionsRes.ok) throw new Error('Failed to load transactions');

      const [budgetsData, categoriesData, walletsData, transactionsData] = await Promise.all([
        budgetsRes.json(),
        categoriesRes.json(),
        walletsRes.json(),
        transactionsRes.json()
      ]);

      setBudgets(budgetsData);
      setCategories(categoriesData.filter((c: any) => c.type === 'Expense'));
      setWallets(walletsData);
      setTransactions(transactionsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    try {
      const url = editingBudget ? `/api/budgets/${editingBudget._id}` : '/api/budgets';
      const method = editingBudget ? 'PUT' : 'POST';
      const body = { ...form };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to save budget');

      if (editingBudget) {
        setBudgets(budgets.map(b => b._id === editingBudget._id ? data : b));
      } else {
        setBudgets([data, ...budgets]);
      }
      resetForm();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unknown error');
    }
  }

  async function deleteBudget(id: string) {
    if (!confirm('Bạn có chắc muốn xóa ngân sách này?')) return;
    try {
      const res = await fetch(`/api/budgets/${id}`, {
        method: 'DELETE',
        
      });
      if (!res.ok) throw new Error('Failed to delete budget');
      setBudgets(budgets.filter(b => b._id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    }
  }

  function editBudget(budget: any) {
    setEditingBudget(budget);
    setForm({
      category_id: budget.category_id,
      wallet_id: budget.wallet_id || '',
      amount: budget.amount.toString(),
      period: budget.period,
      start_date: toDateInputValue(new Date(budget.start_date)),
      end_date: toDateInputValue(new Date(budget.end_date))
    });
    setShowForm(true);
    setSubmitError(null);
  }

  function resetForm() {
    setEditingBudget(null);
    setForm(createEmptyBudgetForm());
    setShowForm(false);
    setSubmitError(null);
  }

  // Calculate spent amounts for each budget
  const budgetsWithProgress = budgets.map(budget => {
    const category = categories.find(c => c._id === budget.category_id);
    const wallet = wallets.find(w => w._id === budget.wallet_id);
    const periodStart = new Date(budget.start_date);
    const periodEnd = new Date(budget.end_date);
    periodEnd.setHours(23, 59, 59, 999);
    const spent = transactions
      .filter(t => {
        const transactionDate = new Date(t.date);
        return t.category === category?.name &&
          t.type === 'Expense' &&
          (!budget.wallet_id || t.wallet_id === budget.wallet_id) &&
          transactionDate >= periodStart &&
          transactionDate <= periodEnd;
      })
      .reduce((sum, t) => sum + t.amount, 0);
    const percentage = budget.amount > 0 ? (spent / budget.amount) * 100 : 0;
    const remaining = budget.amount - spent;
    return { ...budget, category, wallet, spent, percentage, remaining };
  });

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse max-w-7xl mx-auto px-4 py-6">
        <div className="h-8 bg-gray-200 rounded w-1/3"></div>
        <div className="h-48 bg-gray-200 rounded-lg"></div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">Quản lý Ngân sách</h1>
          <p className="text-gray-500">Đặt giới hạn chi tiêu theo danh mục và theo dõi tiến độ</p>
        </div>
        <div className="flex gap-2">
          <Link href="/" className="text-gray-600 hover:text-gray-800 text-sm font-medium">
            ← Quay lại Dashboard
          </Link>
          <button
            onClick={() => { resetForm(); setShowForm(true); }}
            className="bg-orange-600 text-white px-4 py-2 rounded hover:bg-orange-700 transition-colors"
          >
            Thêm ngân sách
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
          {error}
        </div>
      )}

      {/* Add/Edit Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-800">
                {editingBudget ? 'Chỉnh sửa ngân sách' : 'Thiết lập ngân sách mới'}
              </h3>
              <button
                onClick={resetForm}
                className="text-gray-400 hover:text-gray-600 text-2xl leading-none"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {submitError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded text-sm">
                  {submitError}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Danh mục <span className="text-red-500">*</span></label>
                <select
                  value={form.category_id}
                  onChange={(e) => setForm({...form, category_id: e.target.value})}
                  className="border p-2 rounded w-full"
                  required
                  disabled={categories.length === 0}
                >
                  <option value="">Chọn danh mục chi tiêu</option>
                  {categories.map((c: any) => (
                    <option key={c._id} value={c._id}>
                      {c.icon} {c.name}
                    </option>
                  ))}
                </select>
                {categories.length === 0 && (
                  <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    Bạn chưa có danh mục chi tiêu. Hãy <Link href="/categories" className="font-semibold underline">tạo danh mục chi tiêu</Link> trước khi thiết lập ngân sách.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Ví (tùy chọn)</label>
                <select
                  value={form.wallet_id}
                  onChange={(e) => setForm({...form, wallet_id: e.target.value})}
                  className="border p-2 rounded w-full"
                >
                  <option value="">Tất cả các ví</option>
                  {wallets.map((w: any) => (
                    <option key={w._id} value={w._id}>{w.name} ({w.type})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Số tiền ngân sách <span className="text-red-500">*</span></label>
                <input
                  type="number"
                  value={form.amount}
                  onChange={(e) => setForm({...form, amount: e.target.value})}
                  placeholder="Ví dụ: 2000000"
                  className="border p-2 rounded w-full"
                  required
                  min="1"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Kỳ hạn</label>
                <select
                  value={form.period}
                  onChange={(e) => setForm({...form, period: e.target.value})}
                  className="border p-2 rounded w-full"
                >
                  <option value="Weekly">Tuần</option>
                  <option value="Monthly">Tháng</option>
                  <option value="Quarterly">Quý</option>
                  <option value="Yearly">Năm</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ngày bắt đầu</label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={(e) => setForm({...form, start_date: e.target.value})}
                    className="border p-2 rounded w-full"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ngày kết thúc</label>
                  <input
                    type="date"
                    value={form.end_date}
                    onChange={(e) => setForm({...form, end_date: e.target.value})}
                    className="border p-2 rounded w-full"
                    required
                  />
                </div>
              </div>
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 bg-gray-100 text-gray-700 py-2 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={categories.length === 0}
                  className="flex-1 bg-orange-600 text-white py-2 rounded-lg hover:bg-orange-700 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {editingBudget ? 'Cập nhật' : 'Tạo ngân sách'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Budgets List */}
      <div className="bg-white rounded-xl shadow border border-gray-100 overflow-hidden">
        {budgetsWithProgress.length === 0 ? (
          <div className="p-12 text-center">
            <svg className="w-16 h-16 mx-auto mb-4 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            <h3 className="text-lg font-medium text-gray-800 mb-2">Chưa có ngân sách nào</h3>
            <p className="text-gray-500 mb-4">Tạo ngân sách đầu tiên để bắt đầu kiểm soát chi tiêu</p>
            <button
              onClick={() => { resetForm(); setShowForm(true); }}
              className="bg-orange-600 text-white px-6 py-2 rounded-lg hover:bg-orange-700 transition-colors"
            >
              Tạo ngân sách đầu tiên
            </button>
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {budgetsWithProgress.map((budget: any) => {
              const isOver = budget.percentage > 100;
              const isWarning = budget.percentage > 80 && budget.percentage <= 100;
              const progressColor = isOver ? 'bg-red-500' : isWarning ? 'bg-yellow-500' : 'bg-green-500';
              const statusColor = isOver ? 'text-red-600' : isWarning ? 'text-yellow-600' : 'text-green-600';
              const statusText = isOver ? 'Vượt ngân sách' : isWarning ? 'Sắp vượt ngân sách' : 'Trong ngân sách';

              return (
                <div key={budget._id} className="p-6 hover:bg-gray-50 transition-colors">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div
                        className="w-14 h-14 rounded-xl flex items-center justify-center text-2xl"
                        style={{ backgroundColor: budget.category?.color + '20' || '#6366f120' }}
                      >
                        {budget.category?.icon || '📦'}
                      </div>
                      <div>
                        <h3 className="font-bold text-gray-800 text-lg">{budget.category?.name || 'Unknown'}</h3>
                        <p className="text-sm text-gray-500">
                          {budget.wallet ? `Ví: ${budget.wallet.name}` : 'Tất cả ví'} • {budget.period}
                        </p>
                        <p className="text-xs text-gray-400">
                          {new Date(budget.start_date).toLocaleDateString('vi-VN')} - {new Date(budget.end_date).toLocaleDateString('vi-VN')}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col md:items-end md:flex-row gap-4 w-full md:w-auto">
                      <div className="w-full md:w-48">
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-gray-600">Đã chi</span>
                          <span className="font-medium text-gray-800">{budget.spent.toLocaleString()} VND</span>
                        </div>
                        <div className="h-3 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className={`${progressColor} h-full rounded-full transition-all`}
                            style={{ width: `${Math.min(budget.percentage, 100)}%` }}
                          ></div>
                        </div>
                        <p className={`text-xs mt-1 ${statusColor} font-medium`}>
                          {budget.percentage.toFixed(1)}% - {statusText}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        <div className="text-right">
                          <p className="text-sm text-gray-500">Ngân sách</p>
                          <p className="font-bold text-gray-800">{budget.amount.toLocaleString()} VND</p>
                        </div>
                        <div className="text-right">
                          <p className={`text-sm ${budget.remaining >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {budget.remaining >= 0 ? 'Còn lại' : 'Vượt'}
                          </p>
                          <p className={`font-bold ${budget.remaining >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {Math.abs(budget.remaining).toLocaleString()} VND
                          </p>
                        </div>

                        <div className="flex gap-2 pt-2">
                          <button
                            onClick={() => editBudget(budget)}
                            className="text-indigo-600 hover:text-indigo-700 text-sm font-medium px-3 py-1 rounded border border-indigo-200 hover:bg-indigo-50 transition-colors"
                          >
                            Sửa
                          </button>
                          <button
                            onClick={() => deleteBudget(budget._id)}
                            className="text-red-600 hover:text-red-700 text-sm font-medium px-3 py-1 rounded border border-red-200 hover:bg-red-50 transition-colors"
                          >
                            Xóa
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
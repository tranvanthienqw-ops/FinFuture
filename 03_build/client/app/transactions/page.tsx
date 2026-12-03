"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<any[]>([]);
  const [wallets, setWallets] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [form, setForm] = useState({
    wallet_id: '',
    category: '',
    amount: '',
    type: 'Expense',
    description: '',
    date: new Date().toISOString().split('T')[0]
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<'all' | 'Income' | 'Expense'>('all');

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setError(null);
      const [transactionsRes, walletsRes, categoriesRes] = await Promise.all([
        fetch(`/api/transactions`, {  }),
        fetch(`/api/wallets`, {  }),
        fetch(`/api/categories`, {  })
      ]);

      if (!transactionsRes.ok) throw new Error('Failed to load transactions');
      if (!walletsRes.ok) throw new Error('Failed to load wallets');
      if (!categoriesRes.ok) throw new Error('Failed to load categories');

      const [transactionsData, walletsData, categoriesData] = await Promise.all([
        transactionsRes.json(),
        walletsRes.json(),
        categoriesRes.json()
      ]);

      setTransactions(transactionsData);
      setWallets(walletsData);
      setCategories(categoriesData);

      // Set default wallet if available
      if (walletsData.length > 0 && !form.wallet_id) {
        setForm(prev => ({ ...prev, wallet_id: walletsData[0]._id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }

  async function addTransaction(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    try {
      const body = { ...form, amount: Number(form.amount) };
      const res = await fetch(`/api/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to add transaction');
      }
      setTransactions([data, ...transactions]);
      setForm(prev => ({ ...prev, category: '', amount: '', description: '', date: new Date().toISOString().split('T')[0] }));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unknown error');
    }
  }

  async function deleteTransaction(id: string) {
    if (!confirm('Bạn có chắc muốn xóa giao dịch này?')) return;
    try {
      const res = await fetch(`/api/transactions/${id}`, {
        method: 'DELETE',
        
      });
      if (!res.ok) throw new Error('Failed to delete transaction');
      setTransactions(transactions.filter(t => t._id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    }
  }

  const filteredTransactions = transactions.filter(t =>
    filterType === 'all' || t.type === filterType
  );

  const sortedTransactions = [...filteredTransactions].sort((a, b) =>
    new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  // Calculate totals
  const totalIncome = transactions.filter(t => t.type === 'Income').reduce((sum, t) => sum + t.amount, 0);
  const totalExpense = transactions.filter(t => t.type === 'Expense').reduce((sum, t) => sum + t.amount, 0);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 bg-gray-200 rounded w-1/3"></div>
        <div className="h-48 bg-gray-200 rounded-lg"></div>
        <div className="h-64 bg-gray-200 rounded-lg"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 py-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">Quản lý Giao dịch</h1>
          <p className="text-gray-500">Thêm, sửa, xóa và theo dõi các giao dịch tài chính</p>
        </div>
        <Link href="/" className="text-gray-600 hover:text-gray-800 text-sm font-medium">
          ← Quay lại Dashboard
        </Link>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
          {error}
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-lg shadow border border-gray-100">
          <p className="text-gray-500 text-sm">Tổng thu nhập</p>
          <p className="text-2xl font-bold text-green-600 mt-1">{totalIncome.toLocaleString()} VND</p>
        </div>
        <div className="bg-white p-4 rounded-lg shadow border border-gray-100">
          <p className="text-gray-500 text-sm">Tổng chi tiêu</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{totalExpense.toLocaleString()} VND</p>
        </div>
        <div className="bg-white p-4 rounded-lg shadow border border-gray-100">
          <p className="text-gray-500 text-sm">Số dư ròng</p>
          <p className={`text-2xl font-bold mt-1 ${totalIncome - totalExpense >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {(totalIncome - totalExpense).toLocaleString()} VND
          </p>
        </div>
      </div>

      {/* Add Transaction Form */}
      <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
        <h3 className="text-lg font-bold mb-4 text-gray-800 flex items-center gap-2">
          <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Thêm giao dịch mới
        </h3>
        <form onSubmit={addTransaction} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
          <div className="md:col-span-2 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Ví <span className="text-red-500">*</span></label>
            <select
              value={form.wallet_id}
              onChange={(e) => setForm({...form, wallet_id: e.target.value})}
              className="border p-2 rounded w-full"
              required
            >
              <option value="">Chọn ví</option>
              {wallets.map((w: any) => (
                <option key={w._id} value={w._id}>{w.name} ({w.type}) - {w.balance.toLocaleString()} VND</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Danh mục <span className="text-red-500">*</span></label>
            <select
              value={form.category}
              onChange={(e) => setForm({...form, category: e.target.value})}
              className="border p-2 rounded w-full"
              required
            >
              <option value="">Chọn danh mục</option>
              {categories
                .filter((c: any) => c.type === form.type)
                .map((c: any) => (
                  <option key={c._id} value={c.name}>
                    {c.icon} {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Số tiền <span className="text-red-500">*</span></label>
            <input
              type="number"
              value={form.amount}
              onChange={(e) => setForm({...form, amount: e.target.value})}
              placeholder="Ví dụ: 150000"
              className="border p-2 rounded w-full"
              required
              min="1"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Loại</label>
            <select
              value={form.type}
              onChange={(e) => setForm({...form, type: e.target.value, category: ''})}
              className="border p-2 rounded w-full"
            >
              <option value="Expense">Chi tiêu</option>
              <option value="Income">Thu nhập</option>
            </select>
          </div>
          <div className="md:col-span-2 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Mô tả</label>
            <input
              value={form.description}
              onChange={(e) => setForm({...form, description: e.target.value})}
              placeholder="Mô tả giao dịch (tùy chọn)"
              className="border p-2 rounded w-full"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Ngày <span className="text-red-500">*</span></label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({...form, date: e.target.value})}
              className="border p-2 rounded w-full"
              required
              max={new Date().toISOString().split('T')[0]}
            />
          </div>
          <div className="md:col-span-2 lg:col-span-6">
            <button
              type="submit"
              className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 font-medium"
              disabled={!form.wallet_id || !form.category || !form.amount}
            >
              Thêm Giao dịch
            </button>
          </div>
        </form>
        {submitError && (
          <div className="mt-3 text-red-600 text-sm">{submitError}</div>
        )}
      </div>

      {/* Transactions List */}
      <div className="bg-white rounded-xl shadow border border-gray-100 overflow-hidden">
        {/* Filter Tabs */}
        <div className="border-b border-gray-200 px-6">
          <nav className="flex -mb-px" role="tablist">
            <button
              onClick={() => setFilterType('all')}
              className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${filterType === 'all' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              role="tab"
              aria-selected={filterType === 'all'}
            >
              Tất cả ({transactions.length})
            </button>
            <button
              onClick={() => setFilterType('Income')}
              className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${filterType === 'Income' ? 'border-green-600 text-green-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              role="tab"
              aria-selected={filterType === 'Income'}
            >
              Thu nhập ({transactions.filter(t => t.type === 'Income').length})
            </button>
            <button
              onClick={() => setFilterType('Expense')}
              className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${filterType === 'Expense' ? 'border-red-600 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              role="tab"
              aria-selected={filterType === 'Expense'}
            >
              Chi tiêu ({transactions.filter(t => t.type === 'Expense').length})
            </button>
          </nav>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="p-3 text-sm font-medium text-gray-600">Ngày</th>
                <th className="p-3 text-sm font-medium text-gray-600">Ví</th>
                <th className="p-3 text-sm font-medium text-gray-600">Danh mục</th>
                <th className="p-3 text-sm font-medium text-gray-600">Loại</th>
                <th className="p-3 text-sm font-medium text-gray-600">Số tiền</th>
                <th className="p-3 text-sm font-medium text-gray-600">Mô tả</th>
                <th className="p-3 text-sm font-medium text-gray-600">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sortedTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-gray-500">
                    <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                    <p>Chưa có giao dịch nào</p>
                  </td>
                </tr>
              ) : (
                sortedTransactions.map((tx: any) => {
                  const wallet = wallets.find(w => w._id === tx.wallet_id);
                  return (
                    <tr key={tx._id} className="hover:bg-gray-50">
                      <td className="p-3 text-sm text-gray-700">{new Date(tx.date).toLocaleDateString('vi-VN')}</td>
                      <td className="p-3 text-sm text-gray-700">{wallet?.name || 'N/A'}</td>
                      <td className="p-3 text-sm text-gray-700">{tx.category}</td>
                      <td className={`p-3 text-sm font-medium ${tx.type === 'Expense' ? 'text-red-600' : 'text-green-600'}`}>
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100">
                          {tx.type === 'Expense' ? 'Chi' : 'Thu'}
                        </span>
                      </td>
                      <td className="p-3 text-sm text-gray-700 font-medium">{tx.amount.toLocaleString('vi-VN')} VND</td>
                      <td className="p-3 text-sm text-gray-500">{tx.description || '-'}</td>
                      <td className="p-3">
                        <button
                          onClick={() => deleteTransaction(tx._id)}
                          className="text-red-500 hover:text-red-700 text-sm font-medium"
                          title="Xóa giao dịch"
                        >
                          Xóa
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {sortedTransactions.length > 0 && (
          <div className="px-6 py-4 border-t border-gray-200 bg-gray-50">
            <p className="text-sm text-gray-600">
              Hiển thị <strong>{sortedTransactions.length}</strong> / {transactions.length} giao dịch
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

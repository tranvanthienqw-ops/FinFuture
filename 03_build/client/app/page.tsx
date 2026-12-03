"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

export default function Home() {
  const [wallets, setWallets] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [newWallet, setNewWallet] = useState({ name: '', type: 'Cash', balance: '' });
  const [activeTab, setActiveTab] = useState<'overview' | 'wallets' | 'transactions'>('overview');


  useEffect(() => {
    fetchAllData();
  }, []);

  async function fetchAllData() {
    try {
      setError(null);
      const [walletsRes, transactionsRes, categoriesRes, budgetsRes] = await Promise.all([
        fetch(`/api/wallets`, {  }),
        fetch(`/api/transactions`, {  }),
        fetch(`/api/categories`, {  }),
        fetch(`/api/budgets`, {  })
      ]);

      if (!walletsRes.ok) throw new Error('Failed to load wallets');
      if (!transactionsRes.ok) throw new Error('Failed to load transactions');
      if (!categoriesRes.ok) throw new Error('Failed to load categories');
      if (!budgetsRes.ok) throw new Error('Failed to load budgets');

      const [walletsData, transactionsData, categoriesData, budgetsData] = await Promise.all([
        walletsRes.json(),
        transactionsRes.json(),
        categoriesRes.json(),
        budgetsRes.json()
      ]);

      setWallets(walletsData);
      setTransactions(transactionsData);
      setCategories(categoriesData);
      setBudgets(budgetsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }

  async function addWallet(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    try {
      const res = await fetch(`/api/wallets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newWallet.name,
          type: newWallet.type,
          balance: Number(newWallet.balance) || 0
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to add wallet');
      }
      setWallets([...wallets, data]);
      setNewWallet({ name: '', type: 'Cash', balance: '' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unknown error');
    }
  }

  // Calculate totals
  const totalBalance = wallets.reduce((sum, w) => sum + (w.balance || 0), 0);
  const totalIncome = transactions.filter(t => t.type === 'Income').reduce((sum, t) => sum + t.amount, 0);
  const totalExpense = transactions.filter(t => t.type === 'Expense').reduce((sum, t) => sum + t.amount, 0);
  const recentTransactions = [...transactions].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 5);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 bg-gray-200 rounded w-1/4"></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-32 bg-gray-200 rounded-lg"></div>
          <div className="h-32 bg-gray-200 rounded-lg"></div>
          <div className="h-32 bg-gray-200 rounded-lg"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 py-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">Dashboard</h1>
          <p className="text-gray-500">Tổng quan tài chính cá nhân</p>
        </div>
        <div className="flex gap-2">
          <Link href="/transactions" className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 transition-colors">
            Thêm giao dịch
          </Link>
          <Link href="/categories" className="bg-purple-600 text-white px-4 py-2 rounded hover:bg-purple-700 transition-colors">
            Danh mục
          </Link>
          <Link href="/budgets" className="bg-orange-600 text-white px-4 py-2 rounded hover:bg-orange-700 transition-colors">
            Ngân sách
          </Link>
          <Link href="/reports" className="bg-indigo-600 text-white px-4 py-2 rounded hover:bg-indigo-700 transition-colors">
            Báo cáo
          </Link>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
          {error}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-500 text-sm">Tổng tài sản</p>
              <p className="text-3xl font-bold text-gray-800 mt-1">{totalBalance.toLocaleString()} VND</p>
            </div>
            <div className="bg-green-100 p-3 rounded-full">
              <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
        </div>
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-500 text-sm">Thu nhập</p>
              <p className="text-3xl font-bold text-green-600 mt-1">{totalIncome.toLocaleString()} VND</p>
            </div>
            <div className="bg-green-100 p-3 rounded-full">
              <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
              </svg>
            </div>
          </div>
        </div>
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-500 text-sm">Chi tiêu</p>
              <p className="text-3xl font-bold text-red-600 mt-1">{totalExpense.toLocaleString()} VND</p>
            </div>
            <div className="bg-red-100 p-3 rounded-full">
              <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="bg-white rounded-xl shadow border border-gray-100 overflow-hidden">
        <div className="border-b border-gray-200">
          <nav className="flex -mb-px" role="tablist">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-6 py-4 font-medium text-sm border-b-2 transition-colors ${activeTab === 'overview' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              role="tab"
              aria-selected={activeTab === 'overview'}
            >
              Tổng quan
            </button>
            <button
              onClick={() => setActiveTab('wallets')}
              className={`px-6 py-4 font-medium text-sm border-b-2 transition-colors ${activeTab === 'wallets' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              role="tab"
              aria-selected={activeTab === 'wallets'}
            >
              Ví ({wallets.length})
            </button>
            <button
              onClick={() => setActiveTab('transactions')}
              className={`px-6 py-4 font-medium text-sm border-b-2 transition-colors ${activeTab === 'transactions' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              role="tab"
              aria-selected={activeTab === 'transactions'}
            >
              Giao dịch ({transactions.length})
            </button>
          </nav>
        </div>

        <div className="p-6">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Recent Transactions */}
              <div>
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-bold text-gray-800">Giao dịch gần đây</h3>
                  <Link href="/transactions" className="text-sm text-blue-600 hover:text-blue-700">Xem tất cả</Link>
                </div>
                {recentTransactions.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                    <p>Chưa có giao dịch nào</p>
                    <Link href="/transactions" className="mt-2 inline-block text-blue-600 hover:underline">Thêm giao dịch đầu tiên</Link>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          <th className="p-3 text-sm font-medium text-gray-600">Ngày</th>
                          <th className="p-3 text-sm font-medium text-gray-600">Danh mục</th>
                          <th className="p-3 text-sm font-medium text-gray-600">Loại</th>
                          <th className="p-3 text-sm font-medium text-gray-600">Số tiền</th>
                          <th className="p-3 text-sm font-medium text-gray-600">Mô tả</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {recentTransactions.map((tx: any) => (
                          <tr key={tx._id} className="hover:bg-gray-50">
                            <td className="p-3 text-sm text-gray-700">{new Date(tx.date).toLocaleDateString('vi-VN')}</td>
                            <td className="p-3 text-sm text-gray-700">{tx.category}</td>
                            <td className={`p-3 text-sm font-medium ${tx.type === 'Expense' ? 'text-red-600' : 'text-green-600'}`}>{tx.type}</td>
                            <td className="p-3 text-sm text-gray-700">{tx.amount.toLocaleString('vi-VN')} VND</td>
                            <td className="p-3 text-sm text-gray-500">{tx.description || '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Budget Status */}
              {budgets.length > 0 && (
                <div>
                  <h3 className="text-lg font-bold text-gray-800 mb-4">Trạng thái ngân sách</h3>
                  <div className="space-y-4">
                    {budgets.map((budget: any) => {
                      const category = categories.find(c => c._id === budget.category_id);
                      const spent = transactions
                        .filter(t => t.category === category?.name && t.type === 'Expense')
                        .reduce((sum, t) => sum + t.amount, 0);
                      const percentage = budget.amount > 0 ? (spent / budget.amount) * 100 : 0;
                      return (
                        <div key={budget._id} className="bg-gray-50 p-4 rounded-lg">
                          <div className="flex justify-between items-center mb-2">
                            <span className="font-medium text-gray-800">{category?.name || 'Unknown'}</span>
                            <span className="text-sm text-gray-600">{spent.toLocaleString()} / {budget.amount.toLocaleString()} VND</span>
                          </div>
                          <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${percentage > 100 ? 'bg-red-500' : percentage > 80 ? 'bg-yellow-500' : 'bg-green-500'}`}
                              style={{ width: `${Math.min(percentage, 100)}%` }}
                            ></div>
                          </div>
                          <p className="text-xs text-gray-500 mt-1">{percentage.toFixed(1)}% đã sử dụng</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'wallets' && (
            <div className="space-y-4">
              {wallets.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                  <p>Chưa có ví nào</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {wallets.map((wallet: any) => (
                    <div key={wallet._id} className="bg-white p-6 rounded-lg shadow border border-gray-100 hover:shadow-md transition-shadow">
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="text-gray-900 font-medium text-lg">{wallet.name}</h3>
                          <span className="text-sm text-gray-500 block mt-1 capitalize">{wallet.type.toLowerCase()}</span>
                        </div>
                        <div className="bg-gray-100 p-2 rounded-full">
                          <svg className="w-6 h-6 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        </div>
                      </div>
                      <p className="text-2xl font-bold text-gray-800 mt-4">{wallet.balance.toLocaleString()} VND</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Add Wallet Form */}
              <div className="bg-gray-50 p-6 rounded-lg border border-gray-200 mt-6">
                <h3 className="text-lg font-bold mb-4 text-gray-800">Thêm Ví mới</h3>
                <form onSubmit={addWallet} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  <input
                    value={newWallet.name}
                    onChange={(e) => setNewWallet({...newWallet, name: e.target.value})}
                    placeholder="Tên ví (Ví dụ: Tiền mặt)"
                    className="border p-2 rounded w-full"
                    required
                  />
                  <select
                    value={newWallet.type}
                    onChange={(e) => setNewWallet({...newWallet, type: e.target.value})}
                    className="border p-2 rounded w-full"
                  >
                    <option>Cash</option>
                    <option>Bank</option>
                    <option>E-wallet</option>
                  </select>
                  <input
                    type="number"
                    value={newWallet.balance}
                    onChange={(e) => setNewWallet({...newWallet, balance: e.target.value})}
                    placeholder="Số dư ban đầu"
                    className="border p-2 rounded w-full"
                    min="0"
                  />
                  <button
                    type="submit"
                    className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700 transition-colors disabled:opacity-50"
                    disabled={!newWallet.name}
                  >
                    Lưu Ví
                  </button>
                </form>
                {submitError && (
                  <div className="mt-3 text-red-600 text-sm">{submitError}</div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'transactions' && (
            <div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="p-3 text-sm font-medium text-gray-600">Ngày</th>
                      <th className="p-3 text-sm font-medium text-gray-600">Danh mục</th>
                      <th className="p-3 text-sm font-medium text-gray-600">Loại</th>
                      <th className="p-3 text-sm font-medium text-gray-600">Số tiền</th>
                      <th className="p-3 text-sm font-medium text-gray-600">Mô tả</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {transactions.length === 0 ? (
                      <tr><td colSpan={5} className="p-4 text-center text-gray-500">Chưa có giao dịch nào</td></tr>
                    ) : (
                      transactions.map((tx: any) => (
                        <tr key={tx._id} className="hover:bg-gray-50">
                          <td className="p-3 text-sm text-gray-700">{new Date(tx.date).toLocaleDateString('vi-VN')}</td>
                          <td className="p-3 text-sm text-gray-700">{tx.category}</td>
                          <td className={`p-3 text-sm font-medium ${tx.type === 'Expense' ? 'text-red-600' : 'text-green-600'}`}>{tx.type}</td>
                          <td className="p-3 text-sm text-gray-700">{tx.amount.toLocaleString('vi-VN')} VND</td>
                          <td className="p-3 text-sm text-gray-500">{tx.description || '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {transactions.length === 0 && (
                <div className="text-center py-8 text-gray-500">
                  <Link href="/transactions" className="text-blue-600 hover:underline">Đi đến trang quản lý giao dịch</Link>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

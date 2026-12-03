"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

export default function ReportsPage() {
  const [reportData, setReportData] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<'all' | 'month' | 'week'>('all');

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setError(null);
      const [summaryRes, transactionsRes] = await Promise.all([
        fetch(`/api/reports/summary`, {  }),
        fetch(`/api/transactions`, {  })
      ]);

      if (!summaryRes.ok) throw new Error('Failed to load summary');
      if (!transactionsRes.ok) throw new Error('Failed to load transactions');

      const [summaryData, transactionsData] = await Promise.all([
        summaryRes.json(),
        transactionsRes.json()
      ]);

      setReportData(summaryData);
      setTransactions(transactionsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }

  const incomeTransactions = transactions.filter(t => t.type === 'Income');
  const expenseTransactions = transactions.filter(t => t.type === 'Expense');

  const totalIncome = incomeTransactions.reduce((sum, t) => sum + t.amount, 0);
  const totalExpense = expenseTransactions.reduce((sum, t) => sum + t.amount, 0);
  const netBalance = totalIncome - totalExpense;

  // Group expenses by category for visualization
  const expenseByCategory = reportData.filter(item => {
    // Check if any transaction in this category is an expense
    return transactions.some(t => t.category === item._id && t.type === 'Expense');
  }).sort((a, b) => b.total - a.total);

  const maxExpense = expenseByCategory.length > 0 ? expenseByCategory[0].total : 0;

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6 animate-pulse">
        <div className="h-8 bg-gray-200 rounded w-1/3"></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="h-64 bg-gray-200 rounded-xl"></div>
          <div className="h-64 bg-gray-200 rounded-xl"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">Báo cáo Tài chính</h1>
          <p className="text-gray-500">Phân tích chi tiết thu nhập và chi tiêu</p>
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

      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <p className="text-gray-500 text-sm font-medium">Tổng thu nhập</p>
          <p className="text-3xl font-bold text-green-600 mt-2">{totalIncome.toLocaleString()} VND</p>
          <div className="mt-4 flex items-center text-sm text-gray-500">
            <span className="bg-green-100 text-green-700 px-2 py-0.5 rounded mr-2">
              {incomeTransactions.length} giao dịch
            </span>
          </div>
        </div>
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <p className="text-gray-500 text-sm font-medium">Tổng chi tiêu</p>
          <p className="text-3xl font-bold text-red-600 mt-2">{totalExpense.toLocaleString()} VND</p>
          <div className="mt-4 flex items-center text-sm text-gray-500">
            <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded mr-2">
              {expenseTransactions.length} giao dịch
            </span>
          </div>
        </div>
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <p className="text-gray-500 text-sm font-medium">Số dư ròng</p>
          <p className={`text-3xl font-bold mt-2 ${netBalance >= 0 ? 'text-blue-600' : 'text-orange-600'}`}>
            {netBalance.toLocaleString()} VND
          </p>
          <div className="mt-4 flex items-center text-sm text-gray-500">
            <span>Hiệu suất: {totalIncome > 0 ? ((netBalance / totalIncome) * 100).toFixed(1) : 0}%</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Expense by Category Chart */}
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <h3 className="text-lg font-bold text-gray-800 mb-6">Chi tiêu theo danh mục</h3>
          {expenseByCategory.length === 0 ? (
            <div className="text-center py-12 text-gray-500">Chưa có dữ liệu chi tiêu</div>
          ) : (
            <div className="space-y-6">
              {expenseByCategory.map((item) => {
                const percentage = (item.total / totalExpense) * 100;
                const barWidth = (item.total / maxExpense) * 100;
                return (
                  <div key={item._id}>
                    <div className="flex justify-between items-center mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-gray-700">{item._id}</span>
                        <span className="text-xs text-gray-500">({item.count} lần)</span>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-gray-800">{item.total.toLocaleString()} VND</span>
                        <span className="text-xs text-gray-500 ml-2">{percentage.toFixed(1)}%</span>
                      </div>
                    </div>
                    <div className="h-4 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-indigo-500 rounded-full transition-all duration-1000"
                        style={{ width: `${barWidth}%` }}
                      ></div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Activity Log */}
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <h3 className="text-lg font-bold text-gray-800 mb-6">Hoạt động gần đây</h3>
          <div className="space-y-4">
            {transactions.slice(0, 8).map((tx) => (
              <div key={tx._id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white ${tx.type === 'Income' ? 'bg-green-500' : 'bg-red-500'}`}>
                    {tx.type === 'Income' ? '+' : '-'}
                  </div>
                  <div>
                    <p className="font-medium text-gray-800">{tx.category}</p>
                    <p className="text-xs text-gray-500">{new Date(tx.date).toLocaleDateString('vi-VN')}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className={`font-bold ${tx.type === 'Income' ? 'text-green-600' : 'text-red-600'}`}>
                    {tx.type === 'Income' ? '+' : '-'}{tx.amount.toLocaleString()}
                  </p>
                  <p className="text-xs text-gray-400 truncate max-w-[100px]">{tx.description || '-'}</p>
                </div>
              </div>
            ))}
            {transactions.length === 0 && <div className="text-center py-12 text-gray-500">Chưa có hoạt động nào</div>}
            {transactions.length > 0 && (
              <Link href="/transactions" className="block text-center text-sm text-indigo-600 hover:underline mt-4">
                Xem tất cả giao dịch
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Insights */}
      <div className="bg-indigo-900 text-white p-8 rounded-2xl shadow-xl">
        <div className="flex items-center gap-4 mb-4">
          <div className="bg-white/20 p-3 rounded-xl">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold">Gợi ý tài chính</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white/10 p-4 rounded-xl border border-white/20">
            <h4 className="font-bold mb-2">💰 Tỷ lệ tiết kiệm</h4>
            <p className="text-indigo-100 text-sm">
              Bạn đã tiết kiệm được {totalIncome > 0 ? ((netBalance / totalIncome) * 100).toFixed(1) : 0}% thu nhập trong kỳ này.
              Mục tiêu lý tưởng là 20%. {netBalance > 0 ? "Tuyệt vời, hãy duy trì phong độ!" : "Hãy cố gắng cắt giảm các chi tiêu không cần thiết."}
            </p>
          </div>
          <div className="bg-white/10 p-4 rounded-xl border border-white/20">
            <h4 className="font-bold mb-2">📊 Danh mục chi tiêu lớn nhất</h4>
            <p className="text-indigo-100 text-sm">
              {expenseByCategory.length > 0 ? (
                `"${expenseByCategory[0]._id}" là danh mục bạn chi nhiều nhất (${expenseByCategory[0].total.toLocaleString()} VND).
                Hãy kiểm tra xem có thể tối ưu hóa các khoản chi trong danh mục này không.`
              ) : (
                "Chưa có đủ dữ liệu để phân tích chi tiêu."
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { fetchCachedJson, invalidateReferenceData } from "../../lib/reference-data-cache";

export default function CategoriesPage() {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [form, setForm] = useState({
    name: '',
    type: 'Expense',
    icon: '📦',
    color: '#6366f1'
  });

  useEffect(() => {
    loadCategories();
  }, []);

  async function loadCategories() {
    try {
      setError(null);
      const data = await fetchCachedJson<any[]>("/api/categories");
      setCategories(data);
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
      const url = editingCategory ? `/api/categories/${editingCategory._id}` : '/api/categories';
      const method = editingCategory ? 'PUT' : 'POST';
      const body = { ...form };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to save category');

      if (editingCategory) {
        setCategories(categories.map(c => c._id === editingCategory._id ? data : c));
      } else {
        setCategories([data, ...categories]);
      }
      invalidateReferenceData("/api/categories");
      resetForm();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unknown error');
    }
  }

  async function deleteCategory(id: string) {
    if (!confirm('Bạn có chắc muốn xóa danh mục này?')) return;
    try {
      const res = await fetch(`/api/categories/${id}`, {
        method: 'DELETE',
        
      });
      if (!res.ok) throw new Error('Failed to delete category');
      setCategories(categories.filter(c => c._id !== id));
      invalidateReferenceData("/api/categories");
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    }
  }

  function editCategory(category: any) {
    setEditingCategory(category);
    setForm({
      name: category.name,
      type: category.type,
      icon: category.icon,
      color: category.color
    });
    setShowForm(true);
    setSubmitError(null);
  }

  function resetForm() {
    setEditingCategory(null);
    setForm({ name: '', type: 'Expense', icon: '📦', color: '#6366f1' });
    setShowForm(false);
    setSubmitError(null);
  }

  const icons = ['🍔', '🚌', '🎮', '💰', '🛒', '🏠', '💊', '📚', '✈️', '🎁', '💼', '📦'];
  const colors = ['#ef4444', '#f97316', '#8b5cf6', '#22c55e', '#ec4899', '#06b6d4', '#f59e0b', '#6366f1', '#14b8a6', '#a855f7', '#eab308', '#64748b'];

  const expenseCategories = categories.filter(c => c.type === 'Expense');
  const incomeCategories = categories.filter(c => c.type === 'Income');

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
          <h1 className="text-3xl font-bold text-gray-800">Quản lý Danh mục</h1>
          <p className="text-gray-500">Tổ chức chi tiêu và thu nhập theo danh mục</p>
        </div>
        <div className="flex gap-2">
          <Link href="/" className="text-gray-600 hover:text-gray-800 text-sm font-medium">
            ← Quay lại Dashboard
          </Link>
          <button
            onClick={() => { resetForm(); setShowForm(true); }}
            className="bg-indigo-600 text-white px-4 py-2 rounded hover:bg-indigo-700 transition-colors"
          >
            Thêm danh mục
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
                {editingCategory ? 'Chỉnh sửa danh mục' : 'Thêm danh mục mới'}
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
                <label className="block text-sm font-medium text-gray-700 mb-1">Tên danh mục <span className="text-red-500">*</span></label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({...form, name: e.target.value})}
                  placeholder="Ví dụ: Ăn uống, Lương, Đi lại..."
                  className="border p-2 rounded w-full"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Loại <span className="text-red-500">*</span></label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({...form, type: e.target.value})}
                  className="border p-2 rounded w-full"
                >
                  <option value="Expense">Chi tiêu</option>
                  <option value="Income">Thu nhập</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Biểu tượng</label>
                <div className="flex flex-wrap gap-2">
                  {icons.map(icon => (
                    <button
                      type="button"
                      key={icon}
                      onClick={() => setForm({...form, icon})}
                      className={`w-10 h-10 text-2xl rounded-lg border-2 transition-colors ${
                        form.icon === icon ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Màu sắc</label>
                <div className="flex flex-wrap gap-2">
                  {colors.map(color => (
                    <button
                      type="button"
                      key={color}
                      onClick={() => setForm({...form, color})}
                      className={`w-10 h-10 rounded-lg border-2 transition-colors ${
                        form.color === color ? 'border-indigo-500 scale-110' : 'border-transparent hover:border-gray-300'
                      }`}
                      style={{ backgroundColor: color }}
                    ></button>
                  ))}
                </div>
                <input
                  type="color"
                  value={form.color}
                  onChange={(e) => setForm({...form, color: e.target.value})}
                  className="w-10 h-10 mt-2 rounded-lg border border-gray-200 cursor-pointer"
                />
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
                  className="flex-1 bg-indigo-600 text-white py-2 rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  {editingCategory ? 'Cập nhật' : 'Tạo mới'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Expense Categories */}
      <div className="bg-white rounded-xl shadow border border-gray-100 overflow-hidden">
        <div className="p-6 border-b border-gray-200 bg-red-50">
          <div className="flex items-center gap-2">
            <div className="bg-red-100 p-2 rounded-full">
              <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-gray-800">Chi tiêu ({expenseCategories.length})</h2>
          </div>
        </div>
        <div className="p-6">
          {expenseCategories.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
              <p>Chưa có danh mục chi tiêu nào</p>
              <button
                onClick={() => { resetForm(); setForm(prev => ({...prev, type: 'Expense'})); setShowForm(true); }}
                className="mt-2 text-red-600 hover:underline font-medium"
              >
                Thêm danh mục chi tiêu đầu tiên
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {expenseCategories.map((cat: any) => (
                <div
                  key={cat._id}
                  className="bg-gray-50 p-4 rounded-lg border border-gray-100 hover:shadow-md transition-shadow group"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-12 h-12 rounded-lg flex items-center justify-center text-2xl"
                        style={{ backgroundColor: cat.color + '20' }}
                      >
                        {cat.icon}
                      </div>
                      <div>
                        <h3 className="font-medium text-gray-800">{cat.name}</h3>
                        <span className="text-xs text-gray-500">Chi tiêu</span>
                      </div>
                    </div>
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                      <button
                        onClick={() => editCategory(cat)}
                        className="text-indigo-600 hover:text-indigo-700 text-sm font-medium px-2 py-1 rounded"
                        title="Sửa"
                      >
                        Sửa
                      </button>
                      <button
                        onClick={() => deleteCategory(cat._id)}
                        className="text-red-600 hover:text-red-700 text-sm font-medium px-2 py-1 rounded"
                        title="Xóa"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs text-gray-500">
                    <div
                      className="w-4 h-4 rounded"
                      style={{ backgroundColor: cat.color }}
                    ></div>
                    <span>{cat.color}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Income Categories */}
      <div className="bg-white rounded-xl shadow border border-gray-100 overflow-hidden mt-6">
        <div className="p-6 border-b border-gray-200 bg-green-50">
          <div className="flex items-center gap-2">
            <div className="bg-green-100 p-2 rounded-full">
              <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-gray-800">Thu nhập ({incomeCategories.length})</h2>
          </div>
        </div>
        <div className="p-6">
          {incomeCategories.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
              </svg>
              <p>Chưa có danh mục thu nhập nào</p>
              <button
                onClick={() => { resetForm(); setForm(prev => ({...prev, type: 'Income'})); setShowForm(true); }}
                className="mt-2 text-green-600 hover:underline font-medium"
              >
                Thêm danh mục thu nhập đầu tiên
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {incomeCategories.map((cat: any) => (
                <div
                  key={cat._id}
                  className="bg-gray-50 p-4 rounded-lg border border-gray-100 hover:shadow-md transition-shadow group"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-12 h-12 rounded-lg flex items-center justify-center text-2xl"
                        style={{ backgroundColor: cat.color + '20' }}
                      >
                        {cat.icon}
                      </div>
                      <div>
                        <h3 className="font-medium text-gray-800">{cat.name}</h3>
                        <span className="text-xs text-gray-500">Thu nhập</span>
                      </div>
                    </div>
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                      <button
                        onClick={() => editCategory(cat)}
                        className="text-indigo-600 hover:text-indigo-700 text-sm font-medium px-2 py-1 rounded"
                        title="Sửa"
                      >
                        Sửa
                      </button>
                      <button
                        onClick={() => deleteCategory(cat._id)}
                        className="text-red-600 hover:text-red-700 text-sm font-medium px-2 py-1 rounded"
                        title="Xóa"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs text-gray-500">
                    <div
                      className="w-4 h-4 rounded"
                      style={{ backgroundColor: cat.color }}
                    ></div>
                    <span>{cat.color}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

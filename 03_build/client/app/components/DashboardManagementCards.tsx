"use client";

import React, { useState } from "react";
import { invalidateReferenceData } from "../../lib/reference-data-cache";

const money = (value: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(value || 0) + " ₫";
type Wallet = { _id: string; name: string; type: string; balance: number };
type Category = { _id: string; name: string; type: "Income" | "Expense" };
type Saving = { _id: string; name: string; wallet_id: string; principal: number; maturity_amount: number; maturity_date: string };

export default function DashboardManagementCards({
  wallets, categories, savings, onWalletsChange, onCategoriesChange, onSavingsChange
}: {
  wallets: Wallet[];
  categories: Category[];
  savings: Saving[];
  onWalletsChange: (items: Wallet[]) => void;
  onCategoriesChange: (items: Category[]) => void;
  onSavingsChange: (items: Saving[]) => void;
}) {
  const [open, setOpen] = useState<"wallet" | "category" | "saving" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [walletForm, setWalletForm] = useState({ name: "", type: "Bank", balance: "0" });
  const [categoryForm, setCategoryForm] = useState({ name: "", type: "Expense" as "Income" | "Expense" });
  const [savingForm, setSavingForm] = useState({ name: "", wallet_id: wallets[0]?._id || "", principal: "", maturity_amount: "", maturity_date: "" });

  async function submitWallet(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/wallets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...walletForm, balance: Number(walletForm.balance) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message || "Không thể tạo ví");
      invalidateReferenceData("/api/wallets");
      onWalletsChange([...wallets, data]); setWalletForm({ name: "", type: "Bank", balance: "0" }); setOpen(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Có lỗi xảy ra"); } finally { setBusy(false); }
  }
  async function removeWallet(wallet: Wallet) {
    if (!window.confirm("Xoá ví " + wallet.name + "? Ví có giao dịch sẽ không thể xoá.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/wallets/" + wallet._id, { method: "DELETE" });
      const data = await response.json(); if (!response.ok) throw new Error(data.message || "Không thể xoá ví");
      invalidateReferenceData("/api/wallets");
      onWalletsChange(wallets.filter(item => item._id !== wallet._id));
    } catch (e) { setError(e instanceof Error ? e.message : "Có lỗi xảy ra"); } finally { setBusy(false); }
  }
  async function submitCategory(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(categoryForm) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message || "Không thể tạo danh mục");
      invalidateReferenceData("/api/categories");
      onCategoriesChange([...categories, data]); setCategoryForm({ name: "", type: "Expense" }); setOpen(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Có lỗi xảy ra"); } finally { setBusy(false); }
  }
  async function removeCategory(category: Category) {
    if (!window.confirm("Xoá danh mục " + category.name + "? Danh mục đang được giao dịch/ngân sách sử dụng sẽ được bảo vệ.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/categories/" + category._id, { method: "DELETE" });
      const data = await response.json(); if (!response.ok) throw new Error(data.message || "Không thể xoá danh mục");
      invalidateReferenceData("/api/categories");
      onCategoriesChange(categories.filter(item => item._id !== category._id));
    } catch (e) { setError(e instanceof Error ? e.message : "Có lỗi xảy ra"); } finally { setBusy(false); }
  }
  async function submitSaving(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/savings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: savingForm.name, wallet_id: savingForm.wallet_id, principal: Number(savingForm.principal), maturity_amount: Number(savingForm.maturity_amount || savingForm.principal), maturity_date: savingForm.maturity_date }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message || "Không thể tạo khoản tiết kiệm");
      onSavingsChange([...savings, data].sort((a,b) => new Date(a.maturity_date).getTime() - new Date(b.maturity_date).getTime()));
      setSavingForm({ name: "", wallet_id: wallets[0]?._id || "", principal: "", maturity_amount: "", maturity_date: "" }); setOpen(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Có lỗi xảy ra"); } finally { setBusy(false); }
  }
  async function removeSaving(item: Saving) {
    if (!window.confirm("Xoá kế hoạch tiết kiệm " + item.name + "?")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/savings/" + item._id, { method: "DELETE" });
      const data = await response.json(); if (!response.ok) throw new Error(data.message || "Không thể xoá");
      onSavingsChange(savings.filter(s => s._id !== item._id));
    } catch (e) { setError(e instanceof Error ? e.message : "Có lỗi xảy ra"); } finally { setBusy(false); }
  }

  return <section className="ff-management-section" aria-label="Quản lý tài chính nhanh">
    <div className="ff-management-grid">
      <article className="ff-management-card">
        <div className="ff-management-card-head"><span className="ff-management-icon wallet">▣</span><span className="ff-management-count">{wallets.length} ví</span></div>
        <h2>Ví</h2>
        <button type="button" className="ff-management-action" aria-expanded={open === "wallet"} onClick={() => { setError(""); setOpen(open === "wallet" ? null : "wallet"); }}>＋ Thêm / quản lý ví</button>
      </article>
      <article className="ff-management-card">
        <div className="ff-management-card-head"><span className="ff-management-icon category">◷</span><span className="ff-management-count">{categories.length} mục</span></div>
        <h2>Danh mục</h2>
        <button type="button" className="ff-management-action" aria-expanded={open === "category"} onClick={() => { setError(""); setOpen(open === "category" ? null : "category"); }}>＋ Thêm / quản lý danh mục</button>
      </article>
      <article className="ff-management-card">
        <div className="ff-management-card-head"><span className="ff-management-icon saving">◷</span><span className="ff-management-count">{savings.length} khoản</span></div>
        <h2>Tiết kiệm</h2>
        <button type="button" className="ff-management-action" aria-expanded={open === "saving"} onClick={() => { setError(""); setSavingForm({...savingForm,wallet_id:wallets[0]?._id||""}); setOpen(open === "saving" ? null : "saving"); }}>＋ Tạo khoản tiết kiệm</button>
      </article>
    </div>

    {open && <div className="ff-management-expanded ff-management-panel">
      {open === "wallet" && <>
        <h3>Quản lý ví</h3>
        <form onSubmit={submitWallet}>
          <input aria-label="Tên ví" placeholder="Tên ví mới" value={walletForm.name} onChange={e=>setWalletForm({...walletForm,name:e.target.value})} required maxLength={80}/>
          <select aria-label="Loại ví" value={walletForm.type} onChange={e=>setWalletForm({...walletForm,type:e.target.value})}><option value="Cash">Tiền mặt</option><option value="Bank">Ngân hàng</option><option value="E-wallet">Ví điện tử</option></select>
          <input aria-label="Số dư ban đầu" type="number" min="0" placeholder="Số dư ban đầu" value={walletForm.balance} onChange={e=>setWalletForm({...walletForm,balance:e.target.value})}/>
          <button disabled={busy || !walletForm.name.trim()}>Lưu ví</button>
        </form>
        <div className="ff-management-list">{wallets.map(w=><div key={w._id}><span>{w.name} · {money(w.balance)}</span><button type="button" disabled={busy} onClick={()=>void removeWallet(w)}>Xoá</button></div>)}</div>
      </>}
      {open === "category" && <>
        <h3>Quản lý danh mục</h3>
        <form onSubmit={submitCategory}>
          <input aria-label="Tên danh mục" placeholder="Tên danh mục mới" value={categoryForm.name} onChange={e=>setCategoryForm({...categoryForm,name:e.target.value})} required maxLength={80}/>
          <select aria-label="Loại danh mục" value={categoryForm.type} onChange={e=>setCategoryForm({...categoryForm,type:e.target.value as "Income"|"Expense"})}><option value="Expense">Chi tiêu</option><option value="Income">Thu nhập</option></select>
          <button disabled={busy || !categoryForm.name.trim()}>Lưu danh mục</button>
        </form>
        <div className="ff-management-list">{categories.map(c=><div key={c._id}><span>{c.type==="Income"?"↑":"↓"} {c.name}</span><button type="button" disabled={busy} onClick={()=>void removeCategory(c)}>Xoá</button></div>)}</div>
      </>}
      {open === "saving" && <>
        <h3>Thiết lập tiết kiệm</h3>
        <small className="ff-management-help">Đây là kế hoạch theo dõi; hệ thống không tự trừ tiền trong ví.</small>
        {wallets.length===0?<p>Cần tạo ví trước khi thiết lập tiết kiệm.</p>:<form onSubmit={submitSaving}>
          <input aria-label="Tên khoản tiết kiệm" placeholder="Ví dụ: Tiết kiệm mua xe" value={savingForm.name} onChange={e=>setSavingForm({...savingForm,name:e.target.value})} required maxLength={80}/>
          <select aria-label="Ví giữ khoản tiết kiệm" value={savingForm.wallet_id} onChange={e=>setSavingForm({...savingForm,wallet_id:e.target.value})}>{wallets.map(w=><option key={w._id} value={w._id}>{w.name}</option>)}</select>
          <input aria-label="Tiền gốc" type="number" min="1" placeholder="Số tiền gốc (VND)" value={savingForm.principal} onChange={e=>setSavingForm({...savingForm,principal:e.target.value})} required/>
          <input aria-label="Số tiền dự kiến đáo hạn" type="number" min={Number(savingForm.principal)||1} placeholder="Số tiền nhận khi đáo hạn" value={savingForm.maturity_amount} onChange={e=>setSavingForm({...savingForm,maturity_amount:e.target.value})}/>
          <label>Ngày đáo hạn<input aria-label="Ngày đáo hạn" type="date" min={new Date(Date.now()+86400000).toISOString().slice(0,10)} value={savingForm.maturity_date} onChange={e=>setSavingForm({...savingForm,maturity_date:e.target.value})} required/></label>
          <button disabled={busy || !savingForm.name.trim() || !savingForm.wallet_id}>Lưu khoản tiết kiệm</button>
        </form>}
        <div className="ff-management-list">{savings.map(s=><div key={s._id}><span>{s.name} · {money(s.maturity_amount)} · {new Date(s.maturity_date).toLocaleDateString("vi-VN")}</span><button type="button" disabled={busy} onClick={()=>void removeSaving(s)}>Xoá</button></div>)}</div>
      </>}
    </div>}
    {error && <p className="ff-management-error" role="alert">{error}</p>}
  </section>;
}

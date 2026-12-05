"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Wallet = { _id: string; name: string };
type Category = { name?: string; _id?: string; type?: string };

export default function SmartDetectionPage() {
  const [answer, setAnswer] = useState<"pending" | "yes" | "no">("pending");
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [walletId, setWalletId] = useState("");
  const [category, setCategory] = useState("Ăn uống");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("/api/wallets", { cache: "no-store" }).then((r) => r.ok ? r.json() : []),
      fetch("/api/categories", { cache: "no-store" }).then((r) => r.ok ? r.json() : [])
    ]).then(([walletData, categoryData]) => {
      const safeWallets = Array.isArray(walletData) ? walletData : [];
      const safeCategories = Array.isArray(categoryData) ? categoryData : [];
      setWallets(safeWallets);
      setCategories(safeCategories);
      if (safeWallets[0]?._id) setWalletId(safeWallets[0]._id);
      const firstExpense = safeCategories.find((item: any) => item.type === "Expense");
      if (firstExpense?.name) setCategory(firstExpense.name);
    }).catch(() => setMessage("Không thể tải ví và danh mục."));
  }, []);

  async function answerNo() {
    await fetch("/api/smart-detection/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: "no" }) });
    setAnswer("no");
    setMessage("Đã ghi nhận. FinFuture sẽ hạn chế nhắc lại trong vài giờ tới.");
  }

  async function saveExpense(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    const numericAmount = Number(amount);
    if (!walletId || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setMessage("Hãy nhập số tiền hợp lệ và chọn ví.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet_id: walletId, type: "Expense", amount: numericAmount, category, description, date: new Date().toISOString() })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể lưu giao dịch.");
      await fetch("/api/smart-detection/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: "yes" }) });
      setMessage("Đã lưu khoản chi vào FinFuture.");
      setAnswer("no");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không thể lưu giao dịch.");
    } finally { setSaving(false); }
  }

  return <main className="ff-settings-page" style={{ maxWidth: 620 }}>
    <header><span>FINFUTURE AI · SMART DETECTION</span><h1>Bạn vừa tiêu dùng phải không?</h1><p>Đây là dự đoán từ lịch sử chi tiêu theo khung giờ và thời gian bạn sử dụng FinFuture. Ứng dụng không dùng GPS và không đọc hoạt động bên ngoài FinFuture.</p></header>
    {answer === "pending" && <section className="ff-settings-card secondary" style={{ display: "grid", gap: 14 }}>
      <p>FinFuture nhận thấy thời điểm này trùng với một số thói quen chi tiêu trước đây. Bạn có muốn ghi nhận khoản chi không?</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button className="ff-primary-action" type="button" onClick={() => setAnswer("yes")}>Có, tôi vừa chi tiêu</button>
        <button className="ff-settings-switch" type="button" onClick={() => void answerNo()} style={{ width: "auto", padding: "10px 16px", borderRadius: 999 }}>Không phải</button>
      </div>
    </section>}
    {answer === "yes" && <form onSubmit={saveExpense} className="ff-settings-card secondary" style={{ display: "grid", gap: 12 }}>
      <h2>Thông tin khoản chi</h2>
      <label>Số tiền (VND)<input required type="number" min="1" step="1" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Ví dụ: 85000" /></label>
      <label>Nội dung<input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="Ví dụ: Ăn trưa" /></label>
      <label>Danh mục<select value={category} onChange={(e) => setCategory(e.target.value)}>{categories.filter((item) => !item.type || item.type === "Expense").map((item, index) => <option key={item._id || item.name || index} value={item.name || "Khác"}>{item.name || "Khác"}</option>)}</select></label>
      <label>Ví thanh toán<select required value={walletId} onChange={(e) => setWalletId(e.target.value)}><option value="">Chọn ví</option>{wallets.map((wallet) => <option key={wallet._id} value={wallet._id}>{wallet.name}</option>)}</select></label>
      <button type="submit" disabled={saving || !wallets.length} className="ff-primary-action">{saving ? "Đang lưu..." : "Xác nhận và lưu giao dịch"}</button>
    </form>}
    {answer === "no" && <section className="ff-settings-card secondary"><h2>{message || "Đã ghi nhận phản hồi."}</h2><p>FinFuture sẽ dùng phản hồi này để hạn chế những lời nhắc tương tự.</p><Link href="/">Quay lại tổng quan →</Link></section>}
    {message && answer !== "no" && <p className="ff-settings-message" role="status">{message}</p>}
    <p style={{ fontSize: 12, opacity: .7 }}>Bạn có thể tắt tính năng này trong <Link href="/settings">Cài đặt</Link>. Không có giao dịch nào được tự động tạo khi bạn chưa xác nhận.</p>
  </main>;
}

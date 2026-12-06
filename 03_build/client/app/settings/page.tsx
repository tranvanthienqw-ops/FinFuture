"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import SmartDetectionSettings from "../components/SmartDetectionSettings";
import McpAccessSettings from "../components/McpAccessSettings";

export default function SettingsPage() {
  const [advanced, setAdvanced] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/user/preferences", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Không thể tải cài đặt.");
        const data = await response.json();
        setAdvanced(data.advancedFeatures === true);
      })
      .catch(() => setMessage("Không thể tải tùy chọn. Vui lòng tải lại trang."))
      .finally(() => setLoading(false));
  }, []);

  async function toggleAdvanced(value: boolean) {
    setAdvanced(value);
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/user/preferences", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ advancedFeatures: value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể lưu cài đặt.");
      setMessage(value ? "Đã bật các tính năng nâng cao." : "Đã chuyển về giao diện cơ bản.");
      window.dispatchEvent(new CustomEvent("finfuture:advanced-features-changed", { detail: { enabled: value } }));
    } catch (error) {
      setAdvanced(!value);
      setMessage(error instanceof Error ? error.message : "Không thể lưu cài đặt.");
    } finally {
      setSaving(false);
    }
  }

  return <main className="ff-settings-page">
    <header><span>CÁ NHÂN HÓA FINFUTURE</span><h1>Cài đặt ứng dụng</h1><p>Chọn trải nghiệm phù hợp với cách bạn muốn quản lý tài chính.</p></header>
    <SmartDetectionSettings />
    <section className="ff-settings-card">
      <div className="ff-settings-icon">✦</div>
      <div className="ff-settings-copy"><h2>Tính năng nâng cao</h2><p>Bật để hiển thị các công cụ quản lý thủ công, phân tích dòng tiền, tỷ lệ tiết kiệm, biểu đồ tài sản, ngân sách và báo cáo chi tiết trên ứng dụng.</p><small>{advanced ? "Đang dùng chế độ nâng cao" : "Đang dùng chế độ cơ bản · Dashboard tập trung vào trợ lý AI"}</small></div>
      <button type="button" role="switch" aria-checked={advanced} disabled={loading || saving} onClick={() => void toggleAdvanced(!advanced)} className={advanced ? "ff-settings-switch active" : "ff-settings-switch"}><span /></button>
    </section>
    {message && <p className="ff-settings-message">{message}</p>}
    <section className="ff-settings-card secondary"><div className="ff-settings-copy"><h2>Cấu hình trợ lý AI</h2><p>Kết nối Gemini hoặc Groq để trò chuyện với trợ lý tài chính.</p></div><Link href="/settings/ai">Mở cấu hình AI ↗</Link></section>
    <McpAccessSettings />
  </main>;
}

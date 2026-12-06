"use client";

import { useEffect, useState } from "react";

type AllowedUser = { id?: string; name: string; email: string; enabled: boolean };
type IssuedKey = { name: string; email: string; accessKey: string };

export default function McpAccessSettings() {
  const [users, setUsers] = useState<AllowedUser[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [issuedKeys, setIssuedKeys] = useState<IssuedKey[]>([]);

  useEffect(() => {
    fetch("/api/mcp/allowed-users", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Không thể tải danh sách.");
        setUsers(data.users || []);
        if (Array.isArray(data.issuedKeys) && data.issuedKeys.length) setIssuedKeys(data.issuedKeys);
      })
      .catch((error) => setMessage(error instanceof Error ? error.message : "Không thể tải danh sách."))
      .finally(() => setLoading(false));
  }, []);

  async function save(next: AllowedUser[]) {
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch("/api/mcp/allowed-users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ users: next })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Không thể lưu.");
      setUsers(next);
      if (Array.isArray(data.issuedKeys) && data.issuedKeys.length) setIssuedKeys(data.issuedKeys);
      setMessage("Đã cập nhật danh sách quyền truy cập.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không thể lưu danh sách.");
    } finally {
      setSaving(false);
    }
  }

  async function addUser() {
    const nextName = name.trim();
    const nextEmail = email.trim().toLowerCase();
    if (!nextName || !nextEmail) {
      setMessage("Nhập đầy đủ tên và email.");
      return;
    }
    if (users.length >= 20) {
      setMessage("Chỉ hỗ trợ tối đa 20 người.");
      return;
    }
    if (users.some((user) => user.email.toLowerCase() === nextEmail)) {
      setMessage("Email này đã có trong danh sách.");
      return;
    }
    await save([...users, { name: nextName, email: nextEmail, enabled: true }]);
    setName("");
    setEmail("");
  }

  async function toggle(index: number) {
    const next = users.map((user, i) => i === index ? { ...user, enabled: !user.enabled } : user);
    await save(next);
  }

  async function remove(index: number) {
    await save(users.filter((_, i) => i !== index));
  }

  return (
    <section className="ff-settings-card secondary" style={{ display: "block", marginTop: 18 }}>
      <div className="ff-settings-copy">
        <h2>Quản lý quyền ChatGPT MCP</h2>
        <p>Cho phép nhiều tài khoản ChatGPT kết nối vào cùng tài khoản FinFuture. Mỗi người có quyền truy cập riêng; tạm khóa hoặc thu hồi một người sẽ chặn token của người đó mà không ảnh hưởng người khác.</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10, marginTop: 18 }}>
        <input aria-label="Tên người được phép" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên người dùng" maxLength={80} />
        <input aria-label="Email người được phép" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" maxLength={254} />
        <button type="button" disabled={saving || loading} onClick={() => void addUser()}>Thêm quyền truy cập</button>
      </div>

      {issuedKeys.length > 0 && (
        <div style={{ marginTop: 16, padding: 14, borderRadius: 12, border: "1px solid var(--border, #64748b)", background: "var(--surface-secondary, rgba(100,116,139,.12))" }}>
          <strong>Mã truy cập mới — chỉ hiển thị lần này</strong>
          <p style={{ margin: "6px 0 12px", fontSize: 13, opacity: .8 }}>Gửi riêng mã tương ứng cho từng người. Họ cần nhập tên, email và mã này khi kết nối ChatGPT. Không gửi mã trong nhóm công khai.</p>
          {issuedKeys.map((item) => (
            <div key={item.email} style={{ padding: "10px 0", borderTop: "1px solid var(--border, #ddd)" }}>
              <strong>{item.name}</strong><div style={{ fontSize: 13, opacity: .75 }}>{item.email}</div>
              <code style={{ display: "block", overflowWrap: "anywhere", margin: "8px 0" }}>{item.accessKey}</code>
              <button type="button" onClick={() => void navigator.clipboard.writeText(item.accessKey)}>Sao chép mã truy cập</button>
            </div>
          ))}
          <button type="button" onClick={() => setIssuedKeys([])}>Đã lưu mã — ẩn thông tin này</button>
        </div>
      )}

      <div style={{ marginTop: 16, display: "grid", gap: 10 }}>
        {loading ? <p>Đang tải danh sách...</p> : users.length === 0 ? <p>Chưa có người nào được cấp quyền.</p> : users.map((user, index) => (
          <div key={user.id || user.email} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 0", borderTop: "1px solid var(--border, #ddd)" }}>
            <div style={{ minWidth: 0 }}>
              <strong>{user.name}</strong>
              <div style={{ overflowWrap: "anywhere", opacity: 0.75, fontSize: 13 }}>{user.email}</div>
              <small>{user.enabled ? "Đang bật" : "Đã tạm khóa"}</small>
            </div>
            <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
              <button type="button" disabled={saving} onClick={() => void toggle(index)}>{user.enabled ? "Tạm khóa" : "Bật lại"}</button>
              <button type="button" disabled={saving} onClick={() => void remove(index)}>Thu hồi</button>
            </div>
          </div>
        ))}
      </div>
      {message && <p role="status" aria-live="polite" style={{ marginTop: 12 }}>{message}</p>}
      <p style={{ marginTop: 14, fontSize: 12, opacity: 0.72, lineHeight: 1.5 }}>
        Bảo mật: chủ tài khoản tạo mã truy cập riêng cho từng người và gửi mã qua kênh riêng tư. Khi kết nối, người đó cần tên, email và mã truy cập. Mã được lưu dạng băm; không thể xem lại sau khi đóng thông báo. Tạm khóa hoặc thu hồi một người sẽ chặn access token của người đó ngay và ngăn refresh token gia hạn.
      </p>
    </section>
  );
}

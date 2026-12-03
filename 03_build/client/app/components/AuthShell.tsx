"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

type AuthState = "checking" | "authenticated" | "unauthenticated";

export default function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = pathname === "/login" || pathname === "/register";
  const [authState, setAuthState] = useState<AuthState>("checking");
  const [username, setUsername] = useState("");

  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!response.ok) {
          if (!active) return;
          setAuthState("unauthenticated");
          if (!isAuthPage) router.replace("/login");
          return;
        }

        const data = await response.json();
        if (!active) return;
        setUsername(data.user?.username || "");
        setAuthState("authenticated");
        if (isAuthPage) router.replace("/");
      } catch {
        if (!active) return;
        setAuthState("unauthenticated");
        if (!isAuthPage) router.replace("/login");
      }
    }

    verifySession();
    return () => { active = false; };
  }, [isAuthPage, pathname, router]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthState("unauthenticated");
    router.replace("/login");
    router.refresh();
  }

  if (isAuthPage) return <>{children}</>;

  if (authState !== "authenticated") {
    return (
      <div className="min-h-[60vh] grid place-items-center">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
          <p className="mt-4 text-sm text-gray-500">Đang kiểm tra phiên đăng nhập...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <nav className="bg-white border-b border-gray-200 px-4 py-4 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-wrap justify-between items-center gap-3">
          <Link href="/" className="text-xl font-bold text-blue-600">Tài Chính Cá Nhân</Link>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <Link href="/" className="text-gray-600 hover:text-blue-600 font-medium">Dashboard</Link>
            <Link href="/transactions" className="text-gray-600 hover:text-blue-600 font-medium">Giao dịch</Link>
            <Link href="/categories" className="text-gray-600 hover:text-blue-600 font-medium">Danh mục</Link>
            <Link href="/budgets" className="text-gray-600 hover:text-blue-600 font-medium">Ngân sách</Link>
            <Link href="/reports" className="text-gray-600 hover:text-blue-600 font-medium">Báo cáo</Link>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-sm text-gray-500">{username}</span>
            <button onClick={logout} className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Đăng xuất
            </button>
          </div>
        </div>
      </nav>
      <main className="max-w-7xl mx-auto p-4 md:p-6">{children}</main>
    </>
  );
}

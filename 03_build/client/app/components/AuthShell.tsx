"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import SmartDetectionTracker from "./SmartDetectionTracker";
import { deleteDashboardCache } from "../../lib/dashboard-cache";
import { emitAppSignal } from "../../lib/app-signals";
import { clearReferenceDataCache } from "../../lib/reference-data-cache";

type AuthState = "checking" | "authenticated" | "unauthenticated";

const primaryNavigation = [
  { href: "/", label: "Tổng quan" },
  { href: "/transactions", label: "Lịch sử" },
  { href: "/budgets", label: "Ngân sách", advanced: true },
  { href: "/reports", label: "Báo cáo", advanced: true },
  { href: "/categories", label: "Danh mục", advanced: true },
  { href: "/investments", label: "Đầu tư AI", advanced: true },
  { href: "/assistant", label: "Trợ lý AI", advanced: true },
  { href: "/settings", label: "Cài đặt" },
  { href: "/settings/ai", label: "Cấu hình AI" },
];

export default function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = pathname === "/login" || pathname === "/register";
  const [authState, setAuthState] = useState<AuthState>("checking");
  const [username, setUsername] = useState("");
  const [darkMode, setDarkMode] = useState(true);
  const [advancedFeatures, setAdvancedFeatures] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // App remains fully functional when service workers are unavailable.
    });
  }, []);

useEffect(() => {
    const savedTheme = window.localStorage.getItem("finfuture_theme_v2");
    setDarkMode(savedTheme ? savedTheme === "dark" : true);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    document.documentElement.style.colorScheme = darkMode ? "dark" : "light";
    window.localStorage.setItem("finfuture_theme_v2", darkMode ? "dark" : "light");
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    // Restore the last signed-in shell immediately; protected APIs still validate
    // the real server session before returning account data.
    if (window.localStorage.getItem("finfuture_user_id")) {
      setAuthState("authenticated");
    }
    async function verifySession() {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!response.ok) {
          if (active) { window.localStorage.removeItem("finfuture_user_id"); setAuthState("unauthenticated"); }
          return;
        }
        const data = await response.json();
        if (!active) return;
        setUsername(data.user?.username || "");
        setAdvancedFeatures(data.user?.advancedFeatures === true);
        if (data.user?.id) window.localStorage.setItem("finfuture_user_id", data.user.id);
        setAuthState("authenticated");
      } catch {
        if (active) setAuthState("unauthenticated");
      }
    }
    verifySession();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const syncAdvancedFeatures = (event: Event) => {
      const enabled = (event as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
      if (typeof enabled === "boolean") setAdvancedFeatures(enabled);
    };
    window.addEventListener("finfuture:advanced-features-changed", syncAdvancedFeatures);
    return () => window.removeEventListener("finfuture:advanced-features-changed", syncAdvancedFeatures);
  }, []);

  useEffect(() => {
    if (authState === "authenticated" && isAuthPage) router.replace("/");
    if (authState === "unauthenticated" && !isAuthPage) router.replace("/login");
  }, [authState, isAuthPage, router]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    const userId = window.localStorage.getItem("finfuture_user_id");
    if (userId) {
      window.localStorage.removeItem(`finfuture_dashboard_cache_v1:${userId}`);
      void deleteDashboardCache(userId).catch(() => {});
    }
    clearReferenceDataCache();
    window.localStorage.removeItem("finfuture_user_id");
    setAuthState("unauthenticated");
    router.replace("/login");
    router.refresh();
  }

  if (isAuthPage) return <>{children}</>;
  if (authState !== "authenticated") {
    return <div className="min-h-[60vh] grid place-items-center"><div className="text-center"><div className="mx-auto h-10 w-10 animate-spin rounded-full border-[3px] border-indigo-100 border-t-indigo-600" /><p className="mt-4 text-sm text-slate-500">Đang chuẩn bị không gian tài chính...</p></div></div>;
  }

  return <>
    <SmartDetectionTracker />
    <nav className="app-nav">
      <div className="app-nav-inner">
        <Link href="/" className="app-brand" onClick={() => emitAppSignal({ domain: "navigation", action: "opened", destination: "/" })}>
          <span className="app-brand-mark"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17.5 9 11l4 3 8-8" /><path d="M15 6h6v6" /><path d="M4 21h16" /></svg></span>
          <span>FinFuture</span>
        </Link>
        <div className="app-nav-links" aria-label="Điều hướng chính">
          {primaryNavigation.filter((item) => !item.advanced).map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return <Link key={item.href} href={item.href} onClick={() => emitAppSignal({ domain: "navigation", action: "opened", destination: item.href })} className={`app-nav-link ${active ? "active" : ""}`} aria-current={active ? "page" : undefined}>{item.label}</Link>;
          })}
          {advancedFeatures && <details className="app-nav-dropdown" open={primaryNavigation.some((item) => item.advanced && pathname.startsWith(item.href))}>
            <summary className={`app-nav-link app-nav-dropdown-trigger ${primaryNavigation.some((item) => item.advanced && pathname.startsWith(item.href)) ? "active" : ""}`}>Nâng cao <span aria-hidden="true">⌄</span></summary>
            <div className="app-nav-dropdown-menu">
              {primaryNavigation.filter((item) => item.advanced).map((item) => {
                const active = pathname.startsWith(item.href);
                return <Link key={item.href} href={item.href} onClick={() => emitAppSignal({ domain: "navigation", action: "opened", destination: item.href })} className={`app-nav-dropdown-link ${active ? "active" : ""}`} aria-current={active ? "page" : undefined}>{item.label}</Link>;
              })}
            </div>
          </details>}
        </div>
        <div className="app-user">
          <span className="app-user-name">{username}</span>
          <button type="button" onClick={() => setDarkMode((value) => !value)} className="app-theme-toggle" aria-label={darkMode ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"} title={darkMode ? "Giao diện sáng" : "Giao diện tối"}>{darkMode ? "☀️" : "🌙"} <span>{darkMode ? "Sáng" : "Tối"}</span></button>
          <button onClick={logout} className="app-logout">Đăng xuất</button>
        </div>
      </div>
    </nav>
    <main className="app-main">{children}</main>
  </>;
}

import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import AuthShell from "./components/AuthShell";

const inter = Inter({ subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: "FinFuture – Tài chính tương lai",
  applicationName: "FinFuture",
  description: "Ứng dụng quản lý tài chính cá nhân và trợ lý AI",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "FinFuture",
    statusBarStyle: "default"
  },
  formatDetection: { telephone: false }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#4f6df5",
  viewportFit: "cover"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body className={inter.className}>
        <div className="min-h-screen bg-gray-50 font-sans antialiased">
          <AuthShell>{children}</AuthShell>
        </div>
      </body>
    </html>
  );
}

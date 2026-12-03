import "./globals.css";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import AuthShell from "./components/AuthShell";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Web Quản Lý Tài Chính Cá Nhân",
  description: "Ứng dụng quản lý chi tiêu cá nhân"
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

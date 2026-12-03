# Kế hoạch chi tiết cho giai đoạn 02_design

## 1. Plan chi tiết: Database Schema (Mô hình dữ liệu)
- **Mục tiêu**: Định nghĩa cấu trúc bảng, kiểu dữ liệu và mối quan hệ (ERD).
- **Các thực thể chính**:
    - `User`: id, username, email, password_hash, currency_preference.
    - `Wallet`: id, user_id, name, type (Cash, Bank, E-wallet), balance.
    - `Category`: id, user_id (null = system default), name, type (Income/Expense), icon.
    - `Transaction`: id, user_id, wallet_id, category_id, amount, description, date, type.
    - `Budget`: id, user_id, category_id, limit_amount, month/year.

## 2. Plan chi tiết: API Architecture (Cấu trúc API)
- **Mục tiêu**: Xây dựng tài liệu API rõ ràng để Backend và Frontend làm việc tách biệt.
- **Các nhóm API**:
    - `Auth API`: `/api/auth/register`, `/api/auth/login`.
    - `Wallet API`: `GET/POST/PUT/DELETE /api/wallets`.
    - `Transaction API`: `GET/POST/PUT/DELETE /api/transactions` (hỗ trợ query filter: ?start_date=...&end_date=...).
    - `Category API`: `GET/POST /api/categories`.
    - `Report API`: `GET /api/reports/summary`.

## 3. Plan chi tiết: UI/UX Wireframe (Thiết kế giao diện)
- **Mục tiêu**: Định hình trải nghiệm người dùng trên các màn hình chính.
- **Các màn hình**:
    - **Dashboard**: Hiển thị tổng số dư, biểu đồ thu chi, danh sách 5 giao dịch gần nhất.
    - **Transaction Page**: Bảng giao dịch với tính năng search, filter theo ngày, danh mục.
    - **Add/Edit Transaction**: Form nhập liệu thông minh (tự động gợi ý danh mục).
    - **Report Page**: Các tab chuyển đổi giữa báo cáo theo tháng, quý, năm.

## 4. Plan chi tiết: Component Library (Thiết kế thành phần UI)
- **Mục tiêu**: Chuẩn hóa các thành phần để code nhanh và đồng bộ.
- **Các thành phần**:
    - `InputField`, `Select`, `Button`.
    - `TransactionCard` (hiển thị 1 giao dịch).
    - `ChartComponent` (wrapper cho thư viện biểu đồ như Recharts/Chart.js).
    - `Sidebar`, `Navbar`, `Modal`.

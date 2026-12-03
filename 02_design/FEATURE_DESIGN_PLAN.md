# Kế hoạch chi tiết theo từng Feature (Feature-based Design Plan)

Để quản lý dự án hiệu quả, mỗi tính năng sẽ có một kế hoạch riêng bao gồm: **Database**, **API**, và **UI Components**.

## 1. Feature: Hệ thống Người dùng (User Management)
- **Database**: Bảng `Users` (id, email, password_hash, profile_info).
- **API**:
    - `POST /api/auth/register`: Tạo tài khoản, validate email.
    - `POST /api/auth/login`: Xác thực, trả về JWT.
- **UI**:
    - Trang Đăng ký, Đăng nhập (Form validation, loading state).

## 2. Feature: Quản lý Giao dịch (Transaction Management)
- **Database**: Bảng `Transactions` (amount, type, date, description, link to `Wallets`, `Categories`).
- **API**:
    - `POST /api/transactions`: Thêm giao dịch.
    - `GET /api/transactions`: Lấy danh sách (hỗ trợ filter).
    - `PUT/DELETE /api/transactions/:id`: Cập nhật/xóa.
- **UI**:
    - Form nhập liệu giao dịch (Date picker, Category select, Wallet select).
    - Danh sách giao dịch (Table hoặc List view).

## 3. Feature: Quản lý Ví (Wallet Management)
- **Database**: Bảng `Wallets` (name, type, balance).
- **API**:
    - `GET /api/wallets`: Danh sách ví.
    - `POST /api/wallets`: Thêm ví mới.
- **UI**:
    - Card hiển thị số dư từng ví.
    - Modal/Form thêm ví.

## 4. Feature: Báo cáo & Phân tích (Reporting & Analytics)
- **Database**: Aggregation queries trên bảng `Transactions`.
- **API**:
    - `GET /api/reports/summary?month=...`: Lấy tổng thu/chi theo tháng.
- **UI**:
    - Dashboard chart (Pie chart cho categories).
    - Report page (Chi tiết thu chi).

## 5. Feature: Ngân sách (Budget Management)
- **Database**: Bảng `Budgets` (category_id, limit_amount, month).
- **API**:
    - `POST /api/budgets`: Thiết lập hạn mức.
    - `GET /api/budgets`: Theo dõi tiến độ chi tiêu.
- **UI**:
    - Thanh tiến trình (Progress bar) cho từng ngân sách.

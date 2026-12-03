# Kế hoạch Thiết kế (Design Plan) - Web Quản Lý Tài Chính Cá Nhân

Dưới đây là kế hoạch chi tiết cho giai đoạn **02_design**, tập trung vào Database Schema, Kiến trúc ứng dụng, và Thiết kế Giao diện (UI/UX).

## 1. Thiết kế Cơ sở dữ liệu (Database Schema)
- **Users**: Lưu thông tin đăng nhập và hồ sơ cá nhân.
- **Wallets**: Lưu danh sách các ví tiền (Tiền mặt, Ngân hàng, Ví điện tử).
- **Categories**: Phân loại thu/chi (Ăn uống, Lương, Mua sắm...).
- **Transactions**: Bảng lưu trữ chi tiết giao dịch (số tiền, loại, ngày tháng, liên kết với ví và danh mục).
- **Budgets**: Thiết lập hạn mức chi tiêu.

## 2. Thiết kế Kiến trúc (System Architecture)
- **Frontend**: Cấu trúc thư mục Component-based (Atomic Design).
- **Backend**: RESTful API với cấu trúc:
    - `controllers/`: Xử lý request.
    - `models/`: Định nghĩa dữ liệu (Schema).
    - `routes/`: Định nghĩa các endpoints.
    - `services/`: Logic nghiệp vụ phức tạp.

## 3. Thiết kế Giao diện (UI/UX - Mockup Ideas)
- **Dashboard**: Biểu đồ tổng quan thu chi tháng hiện tại, số dư các ví.
- **Add Transaction Modal**: Form nhập liệu nhanh (Số tiền, chọn Ví, chọn Category, Ghi chú).
- **Transaction List**: Bảng hiển thị giao dịch, hỗ trợ filter và search.
- **Reports**: Các biểu đồ dạng tròn (Pie chart) cho danh mục và cột (Bar chart) cho theo dõi thu chi theo thời gian.

## 4. Các bước triển khai kế hoạch này:
1. Phác thảo chi tiết Database Schema (Entity Relationship Diagram).
2. Thiết kế các API endpoint (Request/Response structure).
3. Vẽ các Wireframe cơ bản cho Dashboard và Form nhập liệu.
4. Chốt danh sách các UI Component cần xây dựng (Button, Input, Chart...).

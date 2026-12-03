# Yêu cầu Dự án: Web Quản Lý Tài Chính Cá Nhân

## 1. Chức năng (Functional Requirements)

### Hệ thống Người dùng (User Management)
- Đăng ký/Đăng nhập tài khoản.
- Quản lý hồ sơ cá nhân (thông tin cơ bản, đơn vị tiền tệ).

### Quản lý Tài chính (Finance Management)
- **Giao dịch**: Ghi chép thu nhập, chi tiêu.
- **Phân loại**: Tạo và quản lý danh mục (ăn uống, đi lại, lương, quà tặng...).
- **Ví tiền**: Quản lý các ví (tiền mặt, tài khoản ngân hàng, ví điện tử).
- **Ngân sách**: Thiết lập hạn mức chi tiêu cho từng danh mục/tháng.
- **Giao dịch định kỳ**: Tự động ghi chép các giao dịch lặp lại.

### Báo cáo & Phân tích (Reporting & Analytics)
- Xem biểu đồ thu chi theo ngày/tháng/năm.
- Báo cáo tổng kết tài chính theo danh mục.
- **Xuất dữ liệu**: Xuất báo cáo ra định dạng PDF hoặc CSV.
- **Tìm kiếm & Lọc**: Tìm kiếm giao dịch theo từ khóa, thời gian, danh mục, hoặc số tiền.

## 2. Bảo mật (Security Requirements)
- **Mã hóa**: Sử dụng bcrypt để mã hóa mật khẩu người dùng.
- **Xác thực**: JWT (JSON Web Token) để quản lý phiên làm việc an toàn.
- **Validation**: Kiểm tra dữ liệu đầu vào nghiêm ngặt để ngăn chặn SQL Injection và XSS.
- **Giới hạn**: Triển khai Rate Limiting để ngăn chặn tấn công brute-force.

## 3. Hạ tầng kỹ thuật (Infrastructure Requirements)

### Frontend
- **Framework**: React.js hoặc Next.js.
- **Styling**: Tailwind CSS.

### Backend
- **Framework**: Node.js với Express.js hoặc Python với FastAPI.
- **Database**: PostgreSQL hoặc MongoDB.

### Quản lý Môi trường & Triển khai
- **Cấu hình**: Sử dụng file `.env` để quản lý các biến môi trường.
- **Logging**: Ghi lại lịch sử lỗi (Error logging).
- **Version Control**: Git & GitHub.
- **Hosting**: Vercel, Render hoặc Railway.

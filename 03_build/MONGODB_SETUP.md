# Hướng dẫn kết nối MongoDB (Free Tier với MongoDB Atlas)

Vì tôi là agent, tôi không thể tự động tạo tài khoản hoặc điền mật khẩu cá nhân của bạn. Dưới đây là quy trình bạn cần thực hiện để lấy kết nối:

## Bước 1: Tạo Cluster miễn phí (MongoDB Atlas)
1. Truy cập [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) và đăng ký/đăng nhập.
2. Chọn **"Build a Database"** -> Chọn **"Shared" (Free)**.
3. Chọn khu vực (thường để mặc định gần nhất).
4. **Quan trọng**: Tạo `Database User` (username/password) và lưu lại (bạn sẽ dùng nó trong chuỗi kết nối).
5. Trong mục **Network Access**, chọn **"Add IP Address"** -> Chọn **"Allow Access from Anywhere"** (0.0.0.0/0) để dễ dàng kết nối từ máy local.

## Bước 2: Lấy Connection String
1. Nhấn vào **"Connect"** trên Cluster của bạn.
2. Chọn **"Drivers"**.
3. Copy chuỗi kết nối có dạng:
   `mongodb+srv://<username>:<password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority`

## Bước 3: Cấu hình trong Project (03_build/client)
Sau khi đã khởi tạo project (với lệnh `npx create-next-app@latest`), bạn tạo file `.env.local` ở thư mục gốc của project `client`:

```bash
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.abcde.mongodb.net/ten_database_cua_ban?retryWrites=true&w=majority
```

## Bước 4: Viết hàm kết nối trong Next.js
Tôi sẽ cung cấp cho bạn một hàm kết nối chuẩn (sử dụng Mongoose) để bạn đặt vào thư mục `lib/mongodb.ts` trong dự án.

Bạn hãy thực hiện Bước 1 và Bước 2 đi, sau đó copy chuỗi kết nối đó vào file `.env.local`. Khi xong, hãy báo tôi biết để tôi đưa mã kết nối (Code) cho bạn nhé!

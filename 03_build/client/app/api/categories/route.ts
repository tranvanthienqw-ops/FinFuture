import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Category from "@/models/Category";
import mongoose from "mongoose";

const DEFAULT_CATEGORIES = [
  { name: "Ăn uống", type: "Expense", icon: "🍜", color: "#F97316" },
  { name: "Cà phê", type: "Expense", icon: "☕", color: "#A16207" },
  { name: "Đi chợ & siêu thị", type: "Expense", icon: "🛒", color: "#EAB308" },
  { name: "Mua sắm", type: "Expense", icon: "🛍️", color: "#EC4899" },
  { name: "Quần áo", type: "Expense", icon: "👕", color: "#D946EF" },
  { name: "Đi lại", type: "Expense", icon: "🚌", color: "#0EA5E9" },
  { name: "Xăng xe", type: "Expense", icon: "⛽", color: "#64748B" },
  { name: "Nhà ở", type: "Expense", icon: "🏠", color: "#8B5CF6" },
  { name: "Điện, nước", type: "Expense", icon: "💡", color: "#F59E0B" },
  { name: "Internet & điện thoại", type: "Expense", icon: "📱", color: "#06B6D4" },
  { name: "Sức khỏe", type: "Expense", icon: "🏥", color: "#EF4444" },
  { name: "Thuốc & y tế", type: "Expense", icon: "💊", color: "#F43F5E" },
  { name: "Giáo dục", type: "Expense", icon: "📚", color: "#6366F1" },
  { name: "Giải trí", type: "Expense", icon: "🎮", color: "#A855F7" },
  { name: "Du lịch", type: "Expense", icon: "✈️", color: "#14B8A6" },
  { name: "Làm đẹp & chăm sóc cá nhân", type: "Expense", icon: "💄", color: "#DB2777" },
  { name: "Gia đình", type: "Expense", icon: "👨‍👩‍👧", color: "#F472B6" },
  { name: "Con cái", type: "Expense", icon: "🧸", color: "#FB7185" },
  { name: "Thú cưng", type: "Expense", icon: "🐾", color: "#A3A3A3" },
  { name: "Bảo hiểm", type: "Expense", icon: "🛡️", color: "#0D9488" },
  { name: "Thuế & phí", type: "Expense", icon: "🧾", color: "#78716C" },
  { name: "Trả nợ & vay", type: "Expense", icon: "💳", color: "#DC2626" },
  { name: "Đầu tư", type: "Expense", icon: "📈", color: "#16A34A" },
  { name: "Quà tặng & từ thiện", type: "Expense", icon: "🎁", color: "#E11D48" },
  { name: "Sửa chữa & bảo trì", type: "Expense", icon: "🔧", color: "#475569" },
  { name: "Phí dịch vụ", type: "Expense", icon: "🧰", color: "#64748B" },
  { name: "Khác", type: "Expense", icon: "📦", color: "#94A3B8" },
  { name: "Lương", type: "Income", icon: "💼", color: "#16A34A" },
  { name: "Thưởng", type: "Income", icon: "🏆", color: "#EAB308" },
  { name: "Làm thêm", type: "Income", icon: "⏱️", color: "#0D9488" },
  { name: "Freelance", type: "Income", icon: "💻", color: "#0891B2" },
  { name: "Kinh doanh", type: "Income", icon: "🏪", color: "#2563EB" },
  { name: "Đầu tư", type: "Income", icon: "📊", color: "#059669" },
  { name: "Lãi tiết kiệm", type: "Income", icon: "🏦", color: "#10B981" },
  { name: "Cho thuê tài sản", type: "Income", icon: "🏘️", color: "#7C3AED" },
  { name: "Quà tặng", type: "Income", icon: "🎀", color: "#DB2777" },
  { name: "Hoàn tiền", type: "Income", icon: "↩️", color: "#0EA5E9" },
  { name: "Trợ cấp", type: "Income", icon: "🤝", color: "#65A30D" },
  { name: "Thu nhập khác", type: "Income", icon: "💰", color: "#64748B" }
] as const;

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);

    // Only insert missing defaults; avoid running dozens of upserts on every page visit.
    const existing = await Category.find({ user_id: ownerId })
      .select("name type")
      .lean();
    const existingKeys = new Set(existing.map((item) => `${item.type}::${item.name}`));
    const missingDefaults = DEFAULT_CATEGORIES.filter(
      (item) => !existingKeys.has(`${item.type}::${item.name}`)
    );
    if (missingDefaults.length > 0) {
      await Category.insertMany(
        missingDefaults.map((item) => ({ ...item, user_id: ownerId })),
        { ordered: false }
      );
    }

    const categories = await Category.find({ user_id: ownerId })
      .sort({ type: 1, name: 1 })
      .lean();
    return NextResponse.json(categories);
  } catch (error) {
    console.error("GET /api/categories error:", error);
    return NextResponse.json({ message: "Không thể tải danh mục" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });

    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const type = body.type;
    if (!name || name.length > 80 || !["Income", "Expense"].includes(type)) {
      return NextResponse.json({ message: "Thông tin danh mục không hợp lệ" }, { status: 400 });
    }

    await dbConnect();
    const category = await Category.create({
      user_id: new mongoose.Types.ObjectId(userId),
      name,
      type,
      icon: typeof body.icon === "string" ? body.icon.slice(0, 12) : "📦",
      color: typeof body.color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.color) ? body.color : "#6366f1"
    });
    return NextResponse.json(category, { status: 201 });
  } catch (error) {
    console.error("POST /api/categories error:", error);
    return NextResponse.json({ message: "Không thể tạo danh mục" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import Transaction from "@/models/Transaction";
import Wallet from "@/models/Wallet";
import mongoose from "mongoose";
import { initializeWalletBalance } from "@/lib/wallet-balance";

const PAGE_DEFAULT = 30;
const PAGE_MAX = 100;
type Cursor = { date: string; id: string };

function encodeCursor(value: Cursor) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}
function decodeCursor(value: string): Cursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof parsed.date !== "string" || !Number.isFinite(new Date(parsed.date).getTime()) || !mongoose.Types.ObjectId.isValid(parsed.id)) return null;
    return { date: parsed.date, id: parsed.id };
  } catch { return null; }
}

export async function GET(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
    await dbConnect();
    const { searchParams } = new URL(req.url);
    const ownerId = new mongoose.Types.ObjectId(userId);
    const walletId = searchParams.get("wallet_id");
    const type = searchParams.get("type");
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const limit = Math.min(PAGE_MAX, Math.max(1, Number.parseInt(searchParams.get("limit") || String(PAGE_DEFAULT), 10) || PAGE_DEFAULT));
    const paginated = searchParams.get("paginated") === "1";
    const query: Record<string, any> = { user_id: ownerId };
    const conditions: Record<string, any>[] = [];

    if (walletId) {
      if (!mongoose.Types.ObjectId.isValid(walletId)) return NextResponse.json({ message: "Ví không hợp lệ" }, { status: 400 });
      const id = new mongoose.Types.ObjectId(walletId);
      conditions.push({ $or: [{ wallet_id: id }, { transfer_to_wallet_id: id }] });
    }
    const search = (searchParams.get("q") || "").trim().slice(0, 100);
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.$or = [{ description: { $regex: escaped, $options: "i" } }, { category: { $regex: escaped, $options: "i" } }];
    }
    if (type && ["Income", "Expense", "Transfer"].includes(type)) query.type = type;
    else if (type && type !== "all") return NextResponse.json({ message: "Loại giao dịch không hợp lệ" }, { status: 400 });
    const since = searchParams.get("since");
    if (since) {
      const parsed = new Date(since);
      if (!Number.isFinite(parsed.getTime())) return NextResponse.json({ message: "Mốc thời gian không hợp lệ" }, { status: 400 });
      query.date = { ...(query.date || {}), $gte: parsed };
    }
    if (from || to) {
      const date: Record<string, Date> = { ...(query.date || {}) };
      if (from) { const parsed = new Date(`${from}T00:00:00.000Z`); if (!Number.isFinite(parsed.getTime())) return NextResponse.json({ message: "Ngày bắt đầu không hợp lệ" }, { status: 400 }); date.$gte = parsed; }
      if (to) { const parsed = new Date(`${to}T23:59:59.999Z`); if (!Number.isFinite(parsed.getTime())) return NextResponse.json({ message: "Ngày kết thúc không hợp lệ" }, { status: 400 }); date.$lte = parsed; }
      query.date = date;
    }

    if (paginated) {
      const cursorValue = searchParams.get("cursor");
      if (cursorValue) {
        const cursor = decodeCursor(cursorValue);
        if (!cursor) return NextResponse.json({ message: "Con trỏ phân trang không hợp lệ" }, { status: 400 });
        const cursorDate = new Date(cursor.date);
        const cursorId = new mongoose.Types.ObjectId(cursor.id);
        conditions.push({ $or: [{ date: { $lt: cursorDate } }, { date: cursorDate, _id: { $lt: cursorId } }] });
      }
      if (conditions.length) query.$and = conditions;
      const rows = await Transaction.find(query)
        .select("_id amount date type category description wallet_id transfer_to_wallet_id batch_id batch_index")
        .sort({ date: -1, _id: -1 }).limit(limit + 1).lean();
      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      const last = items[items.length - 1] as any;
      return NextResponse.json({
        items,
        hasMore,
        nextCursor: hasMore && last ? encodeCursor({ date: new Date(last.date).toISOString(), id: String(last._id) }) : null
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    if (conditions.length) query.$and = conditions;
    const transactions = await Transaction.find(query)
      .select("_id amount date type category description wallet_id transfer_to_wallet_id batch_id batch_index")
      .sort({ date: -1, _id: -1 }).lean();
    return NextResponse.json(transactions, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/transactions error:", error);
    return NextResponse.json({ message: "Không thể tải giao dịch" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: "Bạn cần đăng nhập" }, { status: 401 });
  let session: mongoose.ClientSession | undefined;
  let walletMissing = false;
  try {
    const body = await req.json();
    const walletId = typeof body.wallet_id === "string" ? body.wallet_id : "";
    const transferToId = typeof body.transfer_to_wallet_id === "string" ? body.transfer_to_wallet_id : "";
    const amount = Number(body.amount);
    const type = body.type;
    const category = type === "Transfer" ? "Chuyển tiền" : (typeof body.category === "string" ? body.category.trim() : "");
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 500) : "";
    const date = body.date ? new Date(body.date) : new Date();
    if (!mongoose.Types.ObjectId.isValid(walletId) || !Number.isFinite(amount) || amount <= 0 ||
        !["Income", "Expense", "Transfer"].includes(type) || !category || category.length > 80 || Number.isNaN(date.getTime())) {
      return NextResponse.json({ message: "Thông tin giao dịch không hợp lệ" }, { status: 400 });
    }
    if (type === "Transfer" && (!mongoose.Types.ObjectId.isValid(transferToId) || transferToId === walletId)) {
      return NextResponse.json({ message: "Hãy chọn một ví nhận khác với ví nguồn" }, { status: 400 });
    }
    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const sourceId = new mongoose.Types.ObjectId(walletId);
    const destinationId = type === "Transfer" ? new mongoose.Types.ObjectId(transferToId) : null;
    let created: any = null;
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const source = await Wallet.findOne({ _id: sourceId, user_id: ownerId }).session(session!);
      if (!source) { walletMissing = true; throw new Error("WALLET_NOT_FOUND"); }
      await initializeWalletBalance(source, session!);
      const destination = destinationId ? await Wallet.findOne({ _id: destinationId, user_id: ownerId }).session(session!) : null;
      if (destinationId && !destination) { walletMissing = true; throw new Error("DESTINATION_WALLET_NOT_FOUND"); }
      if (destination) await initializeWalletBalance(destination, session!);
      await Wallet.findOneAndUpdate({ _id: sourceId, user_id: ownerId }, { $inc: { balance: type === "Income" ? amount : -amount } }, { new: true, session });
      if (destinationId) await Wallet.findOneAndUpdate({ _id: destinationId, user_id: ownerId }, { $inc: { balance: amount } }, { new: true, session });
      const [record] = await Transaction.create([{ user_id: ownerId, wallet_id: sourceId, transfer_to_wallet_id: destinationId, category, amount, type, description, date }], { session });
      created = record;
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/transactions error:", error);
    if (walletMissing) return NextResponse.json({ message: "Không tìm thấy ví thuộc tài khoản này" }, { status: 404 });
    if (error instanceof mongoose.Error.ValidationError || error instanceof RangeError) return NextResponse.json({ message: "Dữ liệu giao dịch không hợp lệ" }, { status: 400 });
    return NextResponse.json({ message: "Không thể tạo giao dịch. Hãy kiểm tra kết nối cơ sở dữ liệu." }, { status: 500 });
  } finally { if (session) await session.endSession(); }
}

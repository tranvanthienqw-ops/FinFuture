import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { getAuthenticatedUserId } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import McpAllowedUser from "@/models/McpAllowedUser";
import { randomOpaqueToken, sha256 } from "@/lib/mcp-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ownerId = await getAuthenticatedUserId();
    if (!ownerId) return NextResponse.json({ message: "Vui lòng đăng nhập FinFuture." }, { status: 401 });
    await dbConnect();
    const users = await McpAllowedUser.find({ owner_user_id: ownerId })
      .select("name email enabled createdAt")
      .select("+access_key_hash")
      .sort({ createdAt: 1 }).lean();
    const issuedKeys: Array<{ email: string; name: string; accessKey: string }> = [];
    const safeUsers = await Promise.all(users.map(async (user: any) => {
      if (!user.access_key_hash) {
        const accessKey = randomOpaqueToken(32);
        const updated = await McpAllowedUser.updateOne(
          { _id: user._id, $or: [{ access_key_hash: null }, { access_key_hash: { $exists: false } }] },
          { $set: { access_key_hash: sha256(accessKey) } }
        );
        if (updated.modifiedCount === 1) issuedKeys.push({ email: user.email, name: user.name, accessKey });
      }
      return { id: String(user._id), name: user.name, email: user.email, enabled: user.enabled === true, createdAt: user.createdAt };
    }));
    return NextResponse.json({ users: safeUsers, issuedKeys }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET /api/mcp/allowed-users:", error);
    return NextResponse.json({ message: "Không thể tải danh sách quyền MCP." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const ownerId = await getAuthenticatedUserId();
    if (!ownerId) return NextResponse.json({ message: "Vui lòng đăng nhập FinFuture." }, { status: 401 });
    const body = await req.json();
    if (!Array.isArray(body.users) || body.users.length > 20) {
      return NextResponse.json({ message: "Danh sách không hợp lệ (tối đa 20 người)." }, { status: 400 });
    }

    const normalized = body.users.map((item: any) => ({
      name: typeof item?.name === "string" ? item.name.trim() : "",
      email: typeof item?.email === "string" ? item.email.trim().toLowerCase() : "",
      enabled: item?.enabled !== false
    }));
    const seen = new Set<string>();
    for (const item of normalized) {
      if (!item.name || item.name.length > 80 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email) || item.email.length > 254) {
        return NextResponse.json({ message: "Tên hoặc email không hợp lệ." }, { status: 400 });
      }
      if (seen.has(item.email)) {
        return NextResponse.json({ message: "Email bị trùng trong danh sách." }, { status: 400 });
      }
      seen.add(item.email);
    }

    await dbConnect();
    const ownerObjectId = new mongoose.Types.ObjectId(ownerId);
    const issuedKeys: Array<{ email: string; name: string; accessKey: string }> = [];
    for (const item of normalized) {
      const existing = await McpAllowedUser.findOne({ owner_user_id: ownerObjectId, email: item.email }).select("+access_key_hash").lean();
      let accessKey: string | undefined;
      if (!existing || !existing.access_key_hash) {
        accessKey = randomOpaqueToken(32);
        issuedKeys.push({ email: item.email, name: item.name, accessKey });
      }
      await McpAllowedUser.updateOne(
        { owner_user_id: ownerObjectId, email: item.email },
        {
          $set: { name: item.name, enabled: item.enabled, ...(accessKey ? { access_key_hash: sha256(accessKey) } : {}) },
          $setOnInsert: { owner_user_id: ownerObjectId, email: item.email }
        },
        { upsert: true }
      );
    }
    await McpAllowedUser.deleteMany({
      owner_user_id: ownerObjectId,
      ...(normalized.length ? { email: { $nin: normalized.map((item: { email: string }) => item.email) } } : {})
    });
    return NextResponse.json({ success: true, count: normalized.length, issuedKeys });
  } catch (error) {
    console.error("PUT /api/mcp/allowed-users:", error);
    return NextResponse.json({ message: "Không thể lưu danh sách quyền MCP." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth";
import bcrypt from "bcrypt";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (username.length < 2 || username.length > 40) {
      return NextResponse.json({ message: "Tên người dùng phải từ 2 đến 40 ký tự" }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return NextResponse.json({ message: "Email không hợp lệ" }, { status: 400 });
    }
    if (password.length < 8 || password.length > 128) {
      return NextResponse.json({ message: "Mật khẩu phải từ 8 đến 128 ký tự" }, { status: 400 });
    }

    await dbConnect();
    const existingUser = await User.findOne({ email }).lean();
    if (existingUser) {
      return NextResponse.json({ message: "Email này đã được đăng ký" }, { status: 409 });
    }

    const password_hash = await bcrypt.hash(password, 12);
    const newUser = await User.create({ username, email, password_hash });
    const token = createSessionToken(newUser._id.toString());

    const response = NextResponse.json({
      message: "Tạo tài khoản thành công",
      user: { id: newUser._id.toString(), username: newUser.username, email: newUser.email }
    }, { status: 201 });

    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7
    });

    return response;
  } catch (error) {
    console.error("POST /api/auth/register error:", error);
    return NextResponse.json({ message: "Không thể tạo tài khoản lúc này" }, { status: 500 });
  }
}

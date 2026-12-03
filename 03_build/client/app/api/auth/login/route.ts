import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth";
import bcrypt from "bcrypt";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password || email.length > 254 || password.length > 128) {
      return NextResponse.json({ message: "Vui lòng nhập email và mật khẩu hợp lệ" }, { status: 400 });
    }

    await dbConnect();
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return NextResponse.json({ message: "Email hoặc mật khẩu không chính xác" }, { status: 401 });
    }

    const token = createSessionToken(user._id.toString());
    const response = NextResponse.json({
      message: "Đăng nhập thành công",
      user: { id: user._id.toString(), username: user.username, email: user.email }
    });

    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7
    });

    return response;
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json({ message: "Không thể đăng nhập lúc này" }, { status: 500 });
  }
}

import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "session";

export async function getAuthenticatedUserId(): Promise<string | null> {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error("JWT_SECRET is not configured");
    return null;
  }

  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (!token) return null;

    const payload = jwt.verify(token, secret);
    if (
      typeof payload !== "object" ||
      !payload ||
      typeof payload.userId !== "string" ||
      !mongoose.Types.ObjectId.isValid(payload.userId)
    ) {
      return null;
    }

    return payload.userId;
  } catch {
    return null;
  }
}

export function createSessionToken(userId: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not configured");
  return jwt.sign({ userId }, secret, { expiresIn: "7d" });
}

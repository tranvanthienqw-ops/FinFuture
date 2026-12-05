import { afterEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

vi.mock("next/headers", () => ({
  cookies: vi.fn()
}));

import { cookies } from "next/headers";
import { createSessionToken, getAuthenticatedUserId, SESSION_COOKIE } from "@/lib/auth";

const USER_ID = "507f1f77bcf86cd799439011";
const SECRET = "unit-test-secret";

describe("auth helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(cookies).mockReset();
  });

  it("creates a signed seven-day session token", () => {
    vi.stubEnv("JWT_SECRET", SECRET);
    const token = createSessionToken(USER_ID);
    const payload = jwt.verify(token, SECRET) as jwt.JwtPayload;

    expect(payload.userId).toBe(USER_ID);
    expect(payload.exp! - payload.iat!).toBe(7 * 24 * 60 * 60);
  });

  it("returns the user id from a valid session cookie", async () => {
    vi.stubEnv("JWT_SECRET", SECRET);
    const token = jwt.sign({ userId: USER_ID }, SECRET);
    vi.mocked(cookies).mockResolvedValue({
      get: (name: string) => name === SESSION_COOKIE ? { value: token } : undefined
    } as never);

    await expect(getAuthenticatedUserId()).resolves.toBe(USER_ID);
  });

  it("rejects a malformed or expired session", async () => {
    vi.stubEnv("JWT_SECRET", SECRET);
    vi.mocked(cookies).mockResolvedValue({
      get: () => ({ value: "not-a-valid-token" })
    } as never);

    await expect(getAuthenticatedUserId()).resolves.toBeNull();
  });

  it("rejects a token with a non-ObjectId user id", async () => {
    vi.stubEnv("JWT_SECRET", SECRET);
    const token = jwt.sign({ userId: "not-an-object-id" }, SECRET);
    vi.mocked(cookies).mockResolvedValue({
      get: () => ({ value: token })
    } as never);

    await expect(getAuthenticatedUserId()).resolves.toBeNull();
    expect(mongoose.Types.ObjectId.isValid(USER_ID)).toBe(true);
  });

  it("returns null when the cookie is missing", async () => {
    vi.stubEnv("JWT_SECRET", SECRET);
    vi.mocked(cookies).mockResolvedValue({ get: () => undefined } as never);

    await expect(getAuthenticatedUserId()).resolves.toBeNull();
  });
});

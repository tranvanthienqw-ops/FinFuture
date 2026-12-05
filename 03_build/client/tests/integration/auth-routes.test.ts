import { beforeEach, describe, expect, it, vi } from "vitest";

const { dbConnectMock, findOneMock, compareMock } = vi.hoisted(() => ({
  dbConnectMock: vi.fn(),
  findOneMock: vi.fn(),
  compareMock: vi.fn()
}));

vi.mock("@/lib/mongodb", () => ({ default: dbConnectMock }));
vi.mock("@/models/User", () => ({ default: { findOne: findOneMock } }));
vi.mock("bcrypt", () => ({ default: { compare: compareMock } }));

import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";

const USER_ID = "507f1f77bcf86cd799439011";

function loginRequest(body: unknown) {
  return new Request("http://localhost/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

describe("authentication API integration", () => {
  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", "integration-test-secret");
    vi.stubEnv("NODE_ENV", "test");
    dbConnectMock.mockResolvedValue(undefined);
    findOneMock.mockReset();
    compareMock.mockReset();
  });

  it("rejects missing login fields without querying the database", async () => {
    const response = await login(loginRequest({ email: "", password: "" }));
    expect(response.status).toBe(400);
    expect(findOneMock).not.toHaveBeenCalled();
  });

  it("returns 401 for an unknown email or incorrect password", async () => {
    findOneMock.mockResolvedValue(null);
    const response = await login(loginRequest({ email: "person@example.com", password: "wrong" }));

    expect(response.status).toBe(401);
    expect(dbConnectMock).toHaveBeenCalledOnce();
    expect(findOneMock).toHaveBeenCalledWith({ email: "person@example.com" });
  });

  it("normalizes email and issues a session cookie after valid credentials", async () => {
    findOneMock.mockResolvedValue({
      _id: { toString: () => USER_ID },
      username: "Test User",
      email: "person@example.com",
      password_hash: "hashed-password"
    });
    compareMock.mockResolvedValue(true);

    const response = await login(loginRequest({
      email: "  PERSON@EXAMPLE.COM ",
      password: "correct-password"
    }));
    const body = await response.json();
    const cookie = response.headers.get("set-cookie") || "";

    expect(response.status).toBe(200);
    expect(body.user.id).toBe(USER_ID);
    expect(findOneMock).toHaveBeenCalledWith({ email: "person@example.com" });
    expect(compareMock).toHaveBeenCalledWith("correct-password", "hashed-password");
    expect(cookie).toContain("session=");
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
  });

  it("clears the session cookie on logout", async () => {
    const response = await logout();
    const cookie = response.headers.get("set-cookie") || "";

    expect(response.status).toBe(200);
    expect(cookie).toContain("session=");
    expect(cookie.toLowerCase()).toContain("expires=thu, 01 jan 1970");
  });
});

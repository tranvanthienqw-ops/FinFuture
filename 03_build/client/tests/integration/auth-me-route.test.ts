import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAuthenticatedUserIdMock, dbConnectMock, findByIdMock, selectMock, leanMock } = vi.hoisted(() => ({
  getAuthenticatedUserIdMock: vi.fn(),
  dbConnectMock: vi.fn(),
  findByIdMock: vi.fn(),
  selectMock: vi.fn(),
  leanMock: vi.fn()
}));

vi.mock("@/lib/auth", () => ({ getAuthenticatedUserId: getAuthenticatedUserIdMock }));
vi.mock("@/lib/mongodb", () => ({ default: dbConnectMock }));
vi.mock("@/models/User", () => ({ default: { findById: findByIdMock } }));

import { GET } from "@/app/api/auth/me/route";

describe("GET /api/auth/me integration", () => {
  beforeEach(() => {
    getAuthenticatedUserIdMock.mockReset();
    dbConnectMock.mockReset().mockResolvedValue(undefined);
    findByIdMock.mockReset();
    selectMock.mockReset();
    leanMock.mockReset();
    findByIdMock.mockReturnValue({ select: selectMock });
    selectMock.mockReturnValue({ lean: leanMock });
  });

  it("returns 401 and skips database access when session is absent", async () => {
    getAuthenticatedUserIdMock.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(dbConnectMock).not.toHaveBeenCalled();
    expect(findByIdMock).not.toHaveBeenCalled();
  });

  it("returns the authenticated user profile", async () => {
    getAuthenticatedUserIdMock.mockResolvedValue("507f1f77bcf86cd799439011");
    leanMock.mockResolvedValue({
      _id: { toString: () => "507f1f77bcf86cd799439011" },
      username: "Test User",
      email: "person@example.com",
      currency_preference: "VND",
      advanced_features_enabled: true
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(dbConnectMock).toHaveBeenCalledOnce();
    expect(findByIdMock).toHaveBeenCalledWith("507f1f77bcf86cd799439011");
    expect(selectMock).toHaveBeenCalledWith("_id username email currency_preference advanced_features_enabled");
    expect(body.user.email).toBe("person@example.com");
    expect(body.user.currency_preference).toBe("VND");
    expect(body.user.advancedFeatures).toBe(true);
  });

  it("rejects a session whose user record no longer exists", async () => {
    getAuthenticatedUserIdMock.mockResolvedValue("507f1f77bcf86cd799439011");
    leanMock.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, dbMock, findMock, selectMock, sortMock, leanMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  dbMock: vi.fn(),
  findMock: vi.fn(),
  selectMock: vi.fn(),
  sortMock: vi.fn(),
  leanMock: vi.fn()
}));

vi.mock("@/lib/auth", () => ({ getAuthenticatedUserId: authMock }));
vi.mock("@/lib/mongodb", () => ({ default: dbMock }));
vi.mock("@/models/Transaction", () => ({ default: { find: findMock } }));

import { GET } from "@/app/api/dashboard/calendar/route";

describe("GET /api/dashboard/calendar", () => {
  beforeEach(() => {
    authMock.mockReset();
    dbMock.mockReset().mockResolvedValue(undefined);
    findMock.mockReset().mockReturnValue({ select: selectMock });
    selectMock.mockReset().mockReturnValue({ sort: sortMock });
    sortMock.mockReset().mockReturnValue({ lean: leanMock });
    leanMock.mockReset().mockResolvedValue([{ _id: "tx1", type: "Expense", amount: 100 }]);
  });

  it("requires authentication", async () => {
    authMock.mockResolvedValue(null);
    const response = await GET(new Request("http://localhost/api/dashboard/calendar?month=2026-12"));
    expect(response.status).toBe(401);
    expect(findMock).not.toHaveBeenCalled();
  });

  it("rejects invalid month parameters", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    const response = await GET(new Request("http://localhost/api/dashboard/calendar?month=2026-13"));
    expect(response.status).toBe(400);
    expect(findMock).not.toHaveBeenCalled();
  });

  it("loads only the requested local month and income/expense records", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    const response = await GET(new Request("http://localhost/api/dashboard/calendar?month=2026-12&tzOffset=-420"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toHaveLength(1);
    const query = findMock.mock.calls[0][0];
    expect(query.type).toEqual({ $in: ["Income", "Expense"] });
    expect(query.date.$gte.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(query.date.$lt.toISOString()).toBe("2026-12-31T17:00:00.000Z");
    expect(sortMock).toHaveBeenCalledWith({ date: 1, _id: 1 });
  });
});

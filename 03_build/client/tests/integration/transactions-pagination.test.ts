import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, dbMock, findMock, selectMock, sortMock, limitMock, leanMock } = vi.hoisted(() => ({
  authMock: vi.fn(), dbMock: vi.fn(), findMock: vi.fn(), selectMock: vi.fn(), sortMock: vi.fn(), limitMock: vi.fn(), leanMock: vi.fn()
}));
vi.mock("@/lib/auth", () => ({ getAuthenticatedUserId: authMock }));
vi.mock("@/lib/mongodb", () => ({ default: dbMock }));
vi.mock("@/models/Transaction", () => ({ default: { find: findMock } }));
vi.mock("@/models/Wallet", () => ({ default: {} }));
vi.mock("@/lib/wallet-balance", () => ({ initializeWalletBalance: vi.fn() }));

import { GET } from "@/app/api/transactions/route";

function request(query = "") { return new Request(`http://localhost/api/transactions${query ? `?${query}` : ""}`); }

describe("GET /api/transactions pagination", () => {
  beforeEach(() => {
    authMock.mockReset(); dbMock.mockReset().mockResolvedValue(undefined);
    findMock.mockReset().mockReturnValue({ select: selectMock });
    selectMock.mockReset().mockReturnValue({ sort: sortMock });
    sortMock.mockReset().mockReturnValue({ limit: limitMock, lean: leanMock });
    limitMock.mockReset().mockReturnValue({ lean: leanMock });
    leanMock.mockReset().mockResolvedValue([]);
  });

  it("requires an authenticated session", async () => {
    authMock.mockResolvedValue(null);
    const response = await GET(request("paginated=1"));
    expect(response.status).toBe(401);
    expect(dbMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid wallet before querying transactions", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    const response = await GET(request("paginated=1&wallet_id=bad"));
    expect(response.status).toBe(400);
    expect(findMock).not.toHaveBeenCalled();
  });

  it("caps page size and returns a stable page envelope", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    const rows = Array.from({ length: 101 }, (_, index) => ({ _id: `row-${index}`, date: new Date(2026, 0, 1) }));
    leanMock.mockResolvedValue(rows);
    const response = await GET(request("paginated=1&limit=999"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(limitMock).toHaveBeenCalledWith(101);
    expect(body.items).toHaveLength(100);
    expect(body.hasMore).toBe(true);
    expect(typeof body.nextCursor).toBe("string");
  });

  it("rejects malformed cursors", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    const response = await GET(request("paginated=1&cursor=not-a-cursor"));
    expect(response.status).toBe(400);
    expect(findMock).not.toHaveBeenCalled();
  });
});

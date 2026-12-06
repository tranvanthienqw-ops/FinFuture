import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, dbMock, aggregateMock, findMock, selectMock, sortMock, limitMock, leanMock, countMock } = vi.hoisted(() => ({
  authMock: vi.fn(), dbMock: vi.fn(), aggregateMock: vi.fn(), findMock: vi.fn(), selectMock: vi.fn(), sortMock: vi.fn(), limitMock: vi.fn(), leanMock: vi.fn(), countMock: vi.fn()
}));
vi.mock("@/lib/auth", () => ({ getAuthenticatedUserId: authMock }));
vi.mock("@/lib/mongodb", () => ({ default: dbMock }));
vi.mock("@/models/Transaction", () => ({ default: { aggregate: aggregateMock, find: findMock, countDocuments: countMock } }));
import { GET } from "@/app/api/reports/summary/route";

describe("GET /api/reports/summary", () => {
  beforeEach(() => {
    authMock.mockReset(); dbMock.mockReset().mockResolvedValue(undefined);
    aggregateMock.mockReset(); findMock.mockReset().mockReturnValue({ select: selectMock });
    selectMock.mockReset().mockReturnValue({ sort: sortMock });
    sortMock.mockReset().mockReturnValue({ limit: limitMock });
    limitMock.mockReset().mockReturnValue({ lean: leanMock });
    leanMock.mockReset().mockResolvedValue([]); countMock.mockReset().mockResolvedValue(0);
  });

  it("requires authentication", async () => {
    authMock.mockResolvedValue(null);
    const response = await GET(new Request("http://localhost/api/reports/summary?range=month"));
    expect(response.status).toBe(401);
    expect(aggregateMock).not.toHaveBeenCalled();
  });

  it("rejects unsupported ranges", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    const response = await GET(new Request("http://localhost/api/reports/summary?range=quarter"));
    expect(response.status).toBe(400);
    expect(aggregateMock).not.toHaveBeenCalled();
  });

  it("returns grouped totals and recent records for a selected range", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    aggregateMock.mockResolvedValueOnce([{
      totals: [
        { _id: "Income", total: 1000, count: 2 },
        { _id: "Expense", total: 400, count: 3 },
        { _id: "Transfer", total: 250, count: 1 }
      ],
      categories: [{ _id: "Ăn uống", total: 300, count: 2 }],
      recent: [{ _id: "tx1", amount: 400, type: "Expense" }],
      count: [{ total: 6 }]
    }]);
    const response = await GET(new Request("http://localhost/api/reports/summary?range=month"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.income.total).toBe(1000);
    expect(body.expense.total).toBe(400);
    expect(body.net).toBe(600);
    expect(body.savingsRate).toBe(60);
    expect(body.totalTransactions).toBe(6);
    expect(body.expenseByCategory[0].category).toBe("Ăn uống");
    expect(body.recentTransactions).toHaveLength(1);
    expect(aggregateMock).toHaveBeenCalledTimes(1);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, dbMock, aggregateMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  dbMock: vi.fn(),
  aggregateMock: vi.fn()
}));

vi.mock("@/lib/auth", () => ({ getAuthenticatedUserId: authMock }));
vi.mock("@/lib/mongodb", () => ({ default: dbMock }));
vi.mock("@/models/Transaction", () => ({ default: { aggregate: aggregateMock } }));

import { GET } from "@/app/api/dashboard/summary/route";

describe("GET /api/dashboard/summary", () => {
  beforeEach(() => {
    authMock.mockReset();
    dbMock.mockReset().mockResolvedValue(undefined);
    aggregateMock.mockReset();
  });

  it("requires authentication", async () => {
    authMock.mockResolvedValue(null);
    const response = await GET(new Request("http://localhost/api/dashboard/summary"));
    expect(response.status).toBe(401);
    expect(aggregateMock).not.toHaveBeenCalled();
  });

  it("rejects unsupported periods before querying the database", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    const response = await GET(new Request("http://localhost/api/dashboard/summary?period=quarter"));
    expect(response.status).toBe(400);
    expect(dbMock).not.toHaveBeenCalled();
    expect(aggregateMock).not.toHaveBeenCalled();
  });

  it("returns period metrics, recent activity and six-month aggregates in one query", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    aggregateMock.mockResolvedValueOnce([{
      periodTotals: [
        { _id: "Income", total: 1500, count: 2 },
        { _id: "Expense", total: 500, count: 3 },
        { _id: "Transfer", total: 100, count: 1 }
      ],
      periodCategories: [{ _id: "Ăn uống", total: 350 }],
      periodCount: [{ total: 6 }],
      allTimeCount: [{ total: 40 }],
      recent: [{ _id: "tx1", amount: 200, type: "Expense" }],
      monthlyFlow: [{ _id: { year: 2026, month: 12 }, income: 900, expense: 300 }],
      assetBaseFlow: [{ total: 1200 }],
      quickMonthTotals: [
        { _id: "Income", total: 1000 },
        { _id: "Expense", total: 400 }
      ]
    }]);

    const response = await GET(new Request("http://localhost/api/dashboard/summary?period=month&tzOffset=-420"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.period).toBe("month");
    expect(body.periodSummary).toEqual({
      income: 1500,
      expense: 500,
      transactionCount: 6,
      expenseByCategory: [{ category: "Ăn uống", total: 350 }]
    });
    expect(body.quickMonthTotals).toEqual({ income: 1000, expense: 400 });
    expect(body.monthlyFlow).toEqual([{ year: 2026, month: 12, income: 900, expense: 300 }]);
    expect(body.assetBaseFlow).toBe(1200);
    expect(body.allTimeCount).toBe(40);
    expect(body.recentTransactions).toHaveLength(1);

    expect(aggregateMock).toHaveBeenCalledTimes(1);
    const pipeline = aggregateMock.mock.calls[0][0];
    expect(pipeline[0].$match.user_id).toBeDefined();
    expect(pipeline[1].$sort).toEqual({ date: -1, _id: -1 });
    const facets = pipeline.find((stage: any) => stage.$facet)?.$facet;
    expect(facets.periodTotals).toBeDefined();
    expect(facets.monthlyFlow).toBeDefined();
    expect(facets.recent).toContainEqual({ $limit: 6 });
  });

  it("keeps all-time transactions in the all period rather than applying a start date", async () => {
    authMock.mockResolvedValue("507f1f77bcf86cd799439011");
    aggregateMock.mockResolvedValueOnce([{}]);
    const response = await GET(new Request("http://localhost/api/dashboard/summary?period=all"));
    expect(response.status).toBe(200);
    const pipeline = aggregateMock.mock.calls[0][0];
    const facets = pipeline.find((stage: any) => stage.$facet)?.$facet;
    expect(facets.periodTotals.some((stage: any) => stage.$match?.date)).toBe(false);
  });
});

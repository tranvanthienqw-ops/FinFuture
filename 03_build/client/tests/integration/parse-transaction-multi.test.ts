import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, getKeyMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  getKeyMock: vi.fn()
}));

vi.mock("@/lib/auth", () => ({ getAuthenticatedUserId: authMock }));
vi.mock("@/lib/ai-key-vault", () => ({ getStoredAiKey: getKeyMock }));

import { POST } from "@/app/api/ai/parse-transaction/route";

const categories = [
  { name: "Mua sắm", type: "Expense" },
  { name: "Gia đình", type: "Expense" },
  { name: "Thu nhập khác", type: "Income" }
];

function request(input: string) {
  return new Request("http://localhost/api/ai/parse-transaction", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "groq", mode: "parse", input, categories })
  });
}

describe("multi-transaction AI parsing integration", () => {
  beforeEach(() => {
    authMock.mockReset().mockResolvedValue("507f1f77bcf86cd799439011");
    getKeyMock.mockReset().mockResolvedValue("test-groq-key");
  });

  it("returns every separate transaction for one spoken sentence", async () => {
    const modelResponse = {
      transactions: [
        { amount: 20000, type: "Expense", date: "2026-12-04", category: "Mua sắm", description: "Mua quạt" },
        { amount: 100000, type: "Income", date: "2026-12-04", category: "Thu nhập khác", description: "Nhận tiền" },
        { amount: 10000, type: "Expense", date: "2026-12-04", category: "Gia đình", description: "Cho mẹ tiền" }
      ],
      unparsed: []
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(modelResponse) } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } })));

    const response = await POST(request("Hôm qua mua quạt 20k và nhận được 100k sau đó cho lại mẹ 10k"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.transactions).toHaveLength(3);
    expect(body.transaction).toEqual(body.transactions[0]);
    expect(body.transactions.map((item: any) => item.amount)).toEqual([20000, 100000, 10000]);
    expect(body.transactions.map((item: any) => item.type)).toEqual(["Expense", "Income", "Expense"]);
    expect(body.transactions.map((item: any) => item.category)).toEqual(["Mua sắm", "Thu nhập khác", "Gia đình"]);
  });

  it("does not manufacture transactions when amount or date is missing", async () => {
    const modelResponse = {
      transactions: [
        { amount: 20000, type: "Expense", date: "2026-12-04", category: "Mua sắm", description: "Mua quạt" },
        { amount: 0, type: "Expense", date: "2026-12-04", category: "Gia đình", description: "Một khoản thiếu số tiền" },
        { amount: 10000, type: "Expense", date: "2026-02-30", category: "Gia đình", description: "Một ngày không hợp lệ" }
      ],
      unparsed: []
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(modelResponse) } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } })));

    const response = await POST(request("Mua quạt 20k, và có thêm vài khoản khác"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.transactions).toHaveLength(1);
    expect(body.unparsed).toHaveLength(2);
  });

  it("rejects unauthenticated parsing without calling the model", async () => {
    authMock.mockResolvedValue(null);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request("Mua quạt 20k"));
    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

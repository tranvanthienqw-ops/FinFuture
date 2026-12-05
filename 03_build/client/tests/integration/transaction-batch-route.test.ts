import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const {
  authMock,
  dbConnectMock,
  transactionFindMock,
  transactionInsertManyMock,
  walletFindOneMock,
  walletFindOneAndUpdateMock,
  categoryFindMock,
  initializeWalletBalanceMock
} = vi.hoisted(() => ({
  authMock: vi.fn(),
  dbConnectMock: vi.fn(),
  transactionFindMock: vi.fn(),
  transactionInsertManyMock: vi.fn(),
  walletFindOneMock: vi.fn(),
  walletFindOneAndUpdateMock: vi.fn(),
  categoryFindMock: vi.fn(),
  initializeWalletBalanceMock: vi.fn()
}));

vi.mock("@/lib/auth", () => ({ getAuthenticatedUserId: authMock }));
vi.mock("@/lib/mongodb", () => ({ default: dbConnectMock }));
vi.mock("@/models/Transaction", () => ({ default: { find: transactionFindMock, insertMany: transactionInsertManyMock } }));
vi.mock("@/models/Wallet", () => ({ default: { findOne: walletFindOneMock, findOneAndUpdate: walletFindOneAndUpdateMock } }));
vi.mock("@/models/Category", () => ({ default: { find: categoryFindMock } }));
vi.mock("@/lib/wallet-balance", () => ({ initializeWalletBalance: initializeWalletBalanceMock }));

import { POST } from "@/app/api/transactions/batch/route";

const USER_ID = "507f1f77bcf86cd799439011";
const WALLET_ID = "507f1f77bcf86cd799439012";
const BATCH_ID = "550e8400-e29b-41d4-a716-446655440000";

const entries = [
  { amount: 20000, type: "Expense", date: "2026-12-04", category: "Mua sắm", description: "Mua quạt" },
  { amount: 100000, type: "Income", date: "2026-12-04", category: "Thu nhập khác", description: "Nhận tiền" },
  { amount: 10000, type: "Expense", date: "2026-12-04", category: "Gia đình", description: "Cho mẹ tiền" }
];

function request(body: unknown) {
  return new Request("http://localhost/api/transactions/batch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

describe("transaction batch API integration", () => {
  let stored: any[];
  let session: any;
  let walletBalance: number;
  let insertManyFailure: boolean;
  let walletUpdateFailure: boolean;

  beforeEach(() => {
    authMock.mockReset().mockResolvedValue(USER_ID);
    dbConnectMock.mockReset().mockResolvedValue(undefined);
    stored = [];
    walletBalance = 500000;
    insertManyFailure = false;
    walletUpdateFailure = false;

    session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) => {
        // Simulate MongoDB transaction rollback for this integration boundary.
        const storedBefore = [...stored];
        const balanceBefore = walletBalance;
        try {
          await callback();
        } catch (error) {
          stored = storedBefore;
          walletBalance = balanceBefore;
          throw error;
        }
      }),
      endSession: vi.fn().mockResolvedValue(undefined)
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session);

    transactionFindMock.mockImplementation(() => ({
      sort() { return this; },
      session: vi.fn().mockImplementation(async () => stored)
    }));
    transactionInsertManyMock.mockImplementation(async (rows: any[], options: any) => {
      if (options?.ordered !== true || !options?.session) {
        throw new Error("insertMany requires ordered session options");
      }
      if (insertManyFailure) throw new Error("simulated MongoDB insertMany failure");
      const created = rows.map((row, index) => ({ ...row, _id: "created-" + index }));
      stored = [...stored, ...created];
      return created;
    });
    walletFindOneMock.mockReturnValue({
      session: vi.fn().mockResolvedValue({ _id: WALLET_ID, user_id: USER_ID, opening_balance: 500000 })
    });
    walletFindOneAndUpdateMock.mockImplementation(async (_filter: any, update: any) => {
      if (walletUpdateFailure) return null;
      walletBalance += Number(update.$inc.balance);
      return { _id: WALLET_ID, balance: walletBalance };
    });
    categoryFindMock.mockReturnValue({
      session() {
        return { lean: async () => [
          { name: "Mua sắm", type: "Expense" },
          { name: "Thu nhập khác", type: "Income" },
          { name: "Gia đình", type: "Expense" }
        ] };
      }
    });
    initializeWalletBalanceMock.mockImplementation(async (wallet: any) => wallet);
  });

  it("rejects unauthenticated requests", async () => {
    authMock.mockResolvedValue(null);
    const response = await POST(request({ wallet_id: WALLET_ID, batch_id: BATCH_ID, transactions: entries }));
    expect(response.status).toBe(401);
    expect(dbConnectMock).not.toHaveBeenCalled();
  });

  it("rejects invalid batches before opening a database session", async () => {
    const response = await POST(request({
      wallet_id: WALLET_ID,
      batch_id: BATCH_ID,
      transactions: [{ ...entries[0], amount: 0 }]
    }));
    expect(response.status).toBe(400);
    expect(mongoose.startSession).not.toHaveBeenCalled();
  });

  it("inserts all transactions in order and applies one net wallet adjustment", async () => {
    const response = await POST(request({ wallet_id: WALLET_ID, batch_id: BATCH_ID, transactions: entries }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.count).toBe(3);
    expect(body.totals).toEqual({ income: 100000, expense: 30000, net: 70000 });
    expect(transactionInsertManyMock).toHaveBeenCalledOnce();
    expect(transactionInsertManyMock).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ session, ordered: true })
    );
    expect(transactionInsertManyMock.mock.invocationCallOrder[0]).toBeLessThan(
      walletFindOneAndUpdateMock.mock.invocationCallOrder[0]
    );
    expect(walletBalance).toBe(570000);
    expect(walletFindOneAndUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ _id: expect.any(mongoose.Types.ObjectId) }),
      { $inc: { balance: 70000 } },
      expect.objectContaining({ returnDocument: "after", session })
    );
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("does not change the wallet when MongoDB rejects the batch insert", async () => {
    insertManyFailure = true;
    const response = await POST(request({ wallet_id: WALLET_ID, batch_id: BATCH_ID, transactions: entries }));

    expect(response.status).toBe(500);
    expect(walletFindOneAndUpdateMock).not.toHaveBeenCalled();
    expect(walletBalance).toBe(500000);
    expect(stored).toHaveLength(0);
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("rolls back inserted rows if the wallet update fails", async () => {
    walletUpdateFailure = true;
    const response = await POST(request({ wallet_id: WALLET_ID, batch_id: BATCH_ID, transactions: entries }));

    expect(response.status).toBe(400);
    expect(transactionInsertManyMock).toHaveBeenCalledOnce();
    expect(stored).toHaveLength(0);
    expect(walletBalance).toBe(500000);
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("returns the original batch on retry without changing the wallet again", async () => {
    const first = await POST(request({ wallet_id: WALLET_ID, batch_id: BATCH_ID, transactions: entries }));
    expect(first.status).toBe(201);
    expect(walletBalance).toBe(570000);

    walletFindOneAndUpdateMock.mockClear();
    transactionInsertManyMock.mockClear();

    const retry = await POST(request({ wallet_id: WALLET_ID, batch_id: BATCH_ID, transactions: entries }));
    const body = await retry.json();

    expect(retry.status).toBe(200);
    expect(body.duplicate).toBe(true);
    expect(body.count).toBe(3);
    expect(walletBalance).toBe(570000);
    expect(walletFindOneAndUpdateMock).not.toHaveBeenCalled();
    expect(transactionInsertManyMock).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const {
  authMock,
  dbConnectMock,
  transactionFindMock,
  transactionDeleteMock,
  walletFindOneMock,
  walletFindOneAndUpdateMock,
  initializeWalletBalanceMock
} = vi.hoisted(() => ({
  authMock: vi.fn(),
  dbConnectMock: vi.fn(),
  transactionFindMock: vi.fn(),
  transactionDeleteMock: vi.fn(),
  walletFindOneMock: vi.fn(),
  walletFindOneAndUpdateMock: vi.fn(),
  initializeWalletBalanceMock: vi.fn()
}));

vi.mock("@/lib/auth", () => ({ getAuthenticatedUserId: authMock }));
vi.mock("@/lib/mongodb", () => ({ default: dbConnectMock }));
vi.mock("@/models/Transaction", () => ({ default: { find: transactionFindMock, deleteMany: transactionDeleteMock } }));
vi.mock("@/models/Wallet", () => ({ default: { findOne: walletFindOneMock, findOneAndUpdate: walletFindOneAndUpdateMock } }));
vi.mock("@/lib/wallet-balance", () => ({ initializeWalletBalance: initializeWalletBalanceMock }));

import { DELETE } from "@/app/api/transactions/batch/[batchId]/route";

const USER_ID = "507f1f77bcf86cd799439011";
const WALLET_ID = "507f1f77bcf86cd799439012";
const BATCH_ID = "550e8400-e29b-41d4-a716-446655440000";

function request() {
  return new Request("http://localhost/api/transactions/batch/" + BATCH_ID, { method: "DELETE" });
}

describe("transaction batch undo API integration", () => {
  let session: any;

  beforeEach(() => {
    authMock.mockReset().mockResolvedValue(USER_ID);
    dbConnectMock.mockReset().mockResolvedValue(undefined);
    session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
      endSession: vi.fn().mockResolvedValue(undefined)
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session);
    transactionFindMock.mockReturnValue({
      session: vi.fn().mockResolvedValue([
        { wallet_id: WALLET_ID, type: "Expense", amount: 20000 },
        { wallet_id: WALLET_ID, type: "Income", amount: 100000 },
        { wallet_id: WALLET_ID, type: "Expense", amount: 10000 }
      ])
    });
    transactionDeleteMock.mockResolvedValue({ deletedCount: 3 });
    walletFindOneMock.mockReturnValue({
      session: vi.fn().mockResolvedValue({ _id: WALLET_ID, user_id: USER_ID, opening_balance: 500000 })
    });
    walletFindOneAndUpdateMock.mockResolvedValue({ _id: WALLET_ID, balance: 500000 });
    initializeWalletBalanceMock.mockImplementation(async (wallet: any) => wallet);
  });

  it("reverts the batch net from the wallet and deletes every item atomically", async () => {
    const response = await DELETE(request(), { params: Promise.resolve({ batchId: BATCH_ID }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ success: true, count: 3, net: 70000 });
    expect(walletFindOneAndUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ _id: expect.any(mongoose.Types.ObjectId) }),
      { $inc: { balance: -70000 } },
      expect.objectContaining({ returnDocument: "after", session })
    );
    expect(transactionDeleteMock).toHaveBeenCalledOnce();
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("rejects a batch that has already been deleted", async () => {
    transactionFindMock.mockReturnValue({ session: vi.fn().mockResolvedValue([]) });

    const response = await DELETE(request(), { params: Promise.resolve({ batchId: BATCH_ID }) });
    expect(response.status).toBe(404);
    expect(walletFindOneAndUpdateMock).not.toHaveBeenCalled();
    expect(transactionDeleteMock).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests", async () => {
    authMock.mockResolvedValue(null);

    const response = await DELETE(request(), { params: Promise.resolve({ batchId: BATCH_ID }) });
    expect(response.status).toBe(401);
    expect(dbConnectMock).not.toHaveBeenCalled();
  });
});

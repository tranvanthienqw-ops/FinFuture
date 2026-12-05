import { beforeEach, describe, expect, it, vi } from "vitest";

const { aggregateMock, updateOneMock, findOneMock } = vi.hoisted(() => ({
  aggregateMock: vi.fn(),
  updateOneMock: vi.fn(),
  findOneMock: vi.fn()
}));

vi.mock("@/models/Transaction", () => ({ default: { aggregate: aggregateMock } }));
vi.mock("@/models/Wallet", () => ({ default: { updateOne: updateOneMock, findOne: findOneMock } }));

import { initializeWalletBalance } from "@/lib/wallet-balance";

const legacyWallet = (overrides: Record<string, unknown> = {}) => ({
  _id: "507f1f77bcf86cd799439011",
  user_id: "507f1f77bcf86cd799439012",
  balance: 1000,
  opening_balance: undefined,
  ...overrides
}) as Record<string, unknown>;

describe("initializeWalletBalance", () => {
  beforeEach(() => {
    aggregateMock.mockReset();
    updateOneMock.mockReset().mockResolvedValue({ modifiedCount: 1 });
    findOneMock.mockReset();
  });

  it("does not migrate a wallet that already has an opening balance", async () => {
    const wallet = legacyWallet({ opening_balance: 500 });
    await expect(initializeWalletBalance(wallet as never)).resolves.toBe(wallet);
    expect(aggregateMock).not.toHaveBeenCalled();
    expect(updateOneMock).not.toHaveBeenCalled();
  });

  it("migrates a legacy wallet using its existing transaction net", async () => {
    aggregateMock.mockResolvedValue([{ net: 275 }]);
    const refreshedWallet = { ...legacyWallet(), opening_balance: 1000, balance: 1275 };
    findOneMock.mockResolvedValue(refreshedWallet);

    const result = await initializeWalletBalance(legacyWallet() as never);

    expect(aggregateMock).toHaveBeenCalledOnce();
    expect(updateOneMock).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "507f1f77bcf86cd799439011",
        user_id: "507f1f77bcf86cd799439012"
      }),
      { $set: { opening_balance: 1000, balance: 1275 } },
      {}
    );
    expect(result).toBe(refreshedWallet);
  });

  it("throws if the wallet disappears during migration", async () => {
    aggregateMock.mockResolvedValue([]);
    findOneMock.mockResolvedValue(null);

    await expect(initializeWalletBalance(legacyWallet() as never)).rejects.toThrow();
  });
});

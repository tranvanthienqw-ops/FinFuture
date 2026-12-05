import { describe, expect, it } from "vitest";
import { normalizeBatchItems } from "@/lib/transaction-batch";

describe("normalizeBatchItems", () => {
  const example = [
    { amount: 20000, type: "Expense", date: "2026-12-04", category: "Mua sắm", description: "Mua quạt" },
    { amount: 100000, type: "Income", date: "2026-12-04", category: "Thu nhập khác", description: "Nhận tiền" },
    { amount: 10000, type: "Expense", date: "2026-12-04", category: "Gia đình", description: "Cho mẹ tiền" }
  ];

  it("normalizes all entries and calculates the net wallet change", () => {
    const result = normalizeBatchItems(example);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.items).toHaveLength(3);
    expect(result.walletDelta).toBe(70000);
  });

  it("stores date-only values at noon Vietnam time", () => {
    const result = normalizeBatchItems([example[0]]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.items[0].date.toISOString()).toBe("2026-12-04T05:00:00.000Z");
  });

  it("rejects invalid calendar dates", () => {
    const result = normalizeBatchItems([{ ...example[0], date: "2026-02-30" }]);
    expect(result).toEqual({ ok: false, error: "Có giao dịch có ngày không hợp lệ. Không có giao dịch nào được lưu." });
  });

  it("rejects an incomplete item without returning a partial batch", () => {
    const result = normalizeBatchItems([example[0], { ...example[1], amount: 0 }]);
    expect(result.ok).toBe(false);
  });

  it("limits one batch to twenty entries", () => {
    const result = normalizeBatchItems(Array.from({ length: 21 }, () => example[0]));
    expect(result).toEqual({ ok: false, error: "Một lần nhập cần có từ 1 đến 20 giao dịch." });
  });
});

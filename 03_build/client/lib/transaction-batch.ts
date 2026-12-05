export type TransactionType = "Income" | "Expense";

export type NormalizedBatchItem = {
  amount: number;
  type: TransactionType;
  date: Date;
  category: string;
  description: string;
};

export type BatchNormalization =
  | { ok: true; items: NormalizedBatchItem[]; walletDelta: number }
  | { ok: false; error: string };

function parseTransactionDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const input = value.trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [year, month, day] = input.split("-").map(Number);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
    return new Date(input + "T12:00:00+07:00");
  }

  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function normalizeBatchItems(input: unknown): BatchNormalization {
  if (!Array.isArray(input) || input.length < 1 || input.length > 20) {
    return { ok: false, error: "Một lần nhập cần có từ 1 đến 20 giao dịch." };
  }

  const items: NormalizedBatchItem[] = [];
  let walletDelta = 0;

  for (const raw of input) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "Dữ liệu giao dịch không hợp lệ." };
    const item = raw as Record<string, unknown>;
    const amount = Number(item.amount);
    const type = item.type;
    const category = typeof item.category === "string" ? item.category.trim() : "";
    const description = typeof item.description === "string" ? item.description.trim().slice(0, 500) : "";
    const date = parseTransactionDate(item.date);

    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000_000) {
      return { ok: false, error: "Có giao dịch thiếu số tiền hợp lệ. Không có giao dịch nào được lưu." };
    }
    if (type !== "Income" && type !== "Expense") {
      return { ok: false, error: "Có giao dịch chưa xác định được là thu hay chi. Không có giao dịch nào được lưu." };
    }
    if (!category || category.length > 80) {
      return { ok: false, error: "Có giao dịch chưa có danh mục hợp lệ. Không có giao dịch nào được lưu." };
    }
    if (!date) return { ok: false, error: "Có giao dịch có ngày không hợp lệ. Không có giao dịch nào được lưu." };

    items.push({ amount, type, date, category, description });
    walletDelta += type === "Income" ? amount : -amount;
  }

  return { ok: true, items, walletDelta };
}

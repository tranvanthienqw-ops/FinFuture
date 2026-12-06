import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";
import Wallet from "@/models/Wallet";
import Transaction from "@/models/Transaction";
import Budget from "@/models/Budget";
import Category from "@/models/Category";
import SavingPlan from "@/models/SavingPlan";
import McpAllowedUser from "@/models/McpAllowedUser";
import { initializeWalletBalance } from "@/lib/wallet-balance";
import {
  FINFUTURE_ORIGIN,
  MCP_RESOURCE,
  MCP_SCOPE,
  MCP_WRITE_SCOPE,
  verifyMcpAccessToken
} from "@/lib/mcp-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Period = "month" | "3months" | "6months" | "year" | "all";
const READ_AUTH_META = {
  securitySchemes: [{ type: "oauth2", scopes: [MCP_SCOPE] }]
};
const WRITE_AUTH_META = {
  securitySchemes: [{ type: "oauth2", scopes: [MCP_SCOPE, MCP_WRITE_SCOPE] }]
};

function periodStart(period: Period): Date | null {
  const now = new Date();
  if (period === "all") return null;
  if (period === "year") return new Date(now.getFullYear(), 0, 1);
  if (period === "3months") return new Date(now.getFullYear(), now.getMonth() - 2, 1);
  if (period === "6months") return new Date(now.getFullYear(), now.getMonth() - 5, 1);
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

function validDate(value?: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function vnd(value: number): number {
  return Math.round(Number(value || 0));
}

function daysUntil(date: Date): number {
  return Math.ceil((date.getTime() - Date.now()) / 86400000);
}

function writeScopeError(grantedScopes: string) {
  return grantedScopes.split(/\s+/).includes(MCP_WRITE_SCOPE)
    ? null
    : { content: [{ type: "text" as const, text: "Tài khoản này chưa cấp quyền ghi finfuture:write. Hãy kết nối lại và cấp quyền phù hợp." }], isError: true };
}

function addAuthMeta(error: string) {
  return {
    content: [{ type: "text" as const, text: error }],
    isError: true,
    _meta: {
      "mcp/www_authenticate": [
        `Bearer resource_metadata="${FINFUTURE_ORIGIN}/.well-known/oauth-protected-resource", error="invalid_token", error_description="Please connect your FinFuture account."`
      ]
    }
  };
}

async function buildServer(userId: string, grantedScopes: string) {
  const server = new McpServer(
    { name: "finfuture-copilot", version: "1.0.0" },
    {
      instructions:
        "FinFuture Copilot reads the linked account and may write only when the token includes finfuture:write and each exact operation is explicitly confirmed by the user. All amounts are VND unless stated otherwise. Separate actual figures from projections. Do not invent missing data. Transfers are not income or expenses."
    }
  );

  server.registerTool(
    "get_finfuture_profile",
    {
      title: "Tài khoản FinFuture đang kết nối",
      description: "Lấy hồ sơ tài khoản FinFuture đang được liên kết. Dùng để xác nhận dữ liệu thuộc đúng tài khoản trước khi phân tích.",
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: { ...READ_AUTH_META, "openai/profile": true }
    },
    async () => {
      await dbConnect();
      const user = await User.findById(userId).select("username currency_preference").lean();
      if (!user) return addAuthMeta("Tài khoản FinFuture không còn tồn tại hoặc cần kết nối lại.");
      const profileId = "finfuture_" + createHash("sha256").update(String(user._id)).digest("hex").slice(0, 16);
      const profile = {
        id: profileId,
        display_name: String(user.username || "FinFuture user"),
        currency: String(user.currency_preference || "VND"),
        app: "FinFuture"
      };
      return {
        structuredContent: profile,
        content: [{ type: "text", text: "Đã kết nối đúng tài khoản FinFuture: " + profile.display_name + ". Đơn vị tiền tệ: " + profile.currency + "." }]
      };
    }
  );

  server.registerTool(
    "get_financial_overview",
    {
      title: "Tổng quan tài chính",
      description: "Xem tổng số dư tất cả ví, thu nhập, chi tiêu, dòng tiền ròng trong kỳ, khoản tiết kiệm sắp đáo hạn và tài sản dự kiến. Dùng khi người dùng hỏi tình hình tài chính tổng thể.",
      inputSchema: { period: z.enum(["month", "3months", "6months", "year", "all"]).optional() },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: READ_AUTH_META
    },
    async ({ period = "month" }) => {
      await dbConnect();
      const start = periodStart(period as Period);
      const dateFilter = start ? { date: { $gte: start, $lte: new Date() } } : { date: { $lte: new Date() } };
      const [wallets, transactions, savings] = await Promise.all([
        Wallet.find({ user_id: userId }).select("name balance").lean(),
        Transaction.find({ user_id: userId, ...dateFilter }).select("amount type date").limit(10000).lean(),
        SavingPlan.find({ user_id: userId }).select("name principal maturity_amount maturity_date").lean()
      ]);

      const totalBalance = wallets.reduce((sum: number, wallet: any) => sum + Number(wallet.balance || 0), 0);
      const income = transactions.filter((item: any) => item.type === "Income").reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0);
      const expenses = transactions.filter((item: any) => item.type === "Expense").reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0);
      const now = new Date();
      const upcomingSavings = savings
        .filter((item: any) => new Date(item.maturity_date) >= now)
        .sort((a: any, b: any) => new Date(a.maturity_date).getTime() - new Date(b.maturity_date).getTime())
        .map((item: any) => ({
          name: item.name,
          principal: vnd(item.principal),
          maturity_amount: vnd(item.maturity_amount),
          expected_interest: Math.max(0, vnd(item.maturity_amount) - vnd(item.principal)),
          maturity_date: new Date(item.maturity_date).toISOString(),
          days_remaining: daysUntil(new Date(item.maturity_date))
        }));
      const projectedInterest = upcomingSavings.reduce((sum: number, item: any) => sum + item.expected_interest, 0);

      const overview = {
        currency: "VND",
        period,
        wallet_count: wallets.length,
        total_wallet_balance: vnd(totalBalance),
        transaction_count: transactions.length,
        income: vnd(income),
        expenses: vnd(expenses),
        net_cashflow: vnd(income - expenses),
        savings_plan_count: savings.length,
        upcoming_savings: upcomingSavings,
        expected_interest_from_upcoming_savings: vnd(projectedInterest),
        projected_net_worth_at_maturity: vnd(totalBalance + projectedInterest),
        calculation_notes: [
          "Projected net worth adds only expected interest from future savings maturities; principal is assumed already included in current wallet balances.",
          "Transfer records are excluded from income and expenses.",
          "This projection is not a guarantee of maturity proceeds."
        ]
      };
      return {
        structuredContent: overview,
        content: [{ type: "text", text: `Tổng số dư ví: ${overview.total_wallet_balance.toLocaleString("vi-VN")} ₫; thu: ${overview.income.toLocaleString("vi-VN")} ₫; chi: ${overview.expenses.toLocaleString("vi-VN")} ₫; dòng tiền ròng: ${overview.net_cashflow.toLocaleString("vi-VN")} ₫.` }]
      };
    }
  );

  server.registerTool(
    "list_transactions",
    {
      title: "Danh sách giao dịch",
      description: "Tìm giao dịch của tài khoản theo khoảng ngày, loại thu/chi/chuyển ví hoặc danh mục. Kết quả tối đa 100 giao dịch, mới nhất trước.",
      inputSchema: {
        from_date: z.string().optional(),
        to_date: z.string().optional(),
        type: z.enum(["Income", "Expense", "Transfer"]).optional(),
        category: z.string().max(80).optional(),
        limit: z.number().int().min(1).max(100).optional()
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: READ_AUTH_META
    },
    async ({ from_date, to_date, type, category, limit = 50 }) => {
      const from = validDate(from_date);
      const to = validDate(to_date);
      if ((from_date && !from) || (to_date && !to) || (from && to && from > to)) {
        return { content: [{ type: "text", text: "Khoảng ngày không hợp lệ. Dùng định dạng ISO như 2026-12-01." }], isError: true };
      }
      await dbConnect();
      const query: any = { user_id: userId };
      if (type) query.type = type;
      if (category) query.category = category;
      if (from || to) query.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
      const rows = await Transaction.find(query).sort({ date: -1 }).limit(limit).lean();
      const walletIds = [...new Set(rows.map((row: any) => String(row.wallet_id)))];
      const wallets = await Wallet.find({ user_id: userId, _id: { $in: walletIds } }).select("name").lean();
      const walletMap = new Map(wallets.map((wallet: any) => [String(wallet._id), wallet.name]));
      const result = rows.map((row: any) => ({
        id: String(row._id),
        date: new Date(row.date).toISOString(),
        type: row.type,
        amount: vnd(row.amount),
        category: row.category,
        description: row.description || "",
        wallet: walletMap.get(String(row.wallet_id)) || "Ví không xác định"
      }));
      return {
        structuredContent: { count: result.length, transactions: result },
        content: [{ type: "text", text: `Tìm thấy ${result.length} giao dịch phù hợp.` }]
      };
    }
  );

  server.registerTool(
    "analyze_spending",
    {
      title: "Phân tích chi tiêu",
      description: "Phân tích chi tiêu theo danh mục trong tháng, 3 tháng, 6 tháng, năm hoặc khoảng ngày tuỳ chọn. Trả về tổng chi, trung bình ngày và các danh mục chi nhiều nhất.",
      inputSchema: {
        period: z.enum(["month", "3months", "6months", "year", "all"]).optional(),
        from_date: z.string().optional(),
        to_date: z.string().optional()
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: READ_AUTH_META
    },
    async ({ period = "month", from_date, to_date }) => {
      const from = validDate(from_date) || periodStart(period as Period);
      const to = validDate(to_date) || new Date();
      if ((from_date && !validDate(from_date)) || (to_date && !validDate(to_date)) || (from && from > to)) {
        return { content: [{ type: "text", text: "Khoảng ngày không hợp lệ." }], isError: true };
      }
      await dbConnect();
      const query: any = { user_id: userId, type: "Expense", date: { $lte: to } };
      if (from) query.date.$gte = from;
      const rows = await Transaction.find(query).select("amount category date").limit(10000).lean();
      const grouped = new Map<string, number>();
      for (const row of rows as any[]) grouped.set(row.category || "Khác", (grouped.get(row.category || "Khác") || 0) + Number(row.amount || 0));
      const total = rows.reduce((sum: number, row: any) => sum + Number(row.amount || 0), 0);
      const earliestTransaction = rows.reduce((earliest: Date | null, row: any) => {
        const date = new Date(row.date);
        return !earliest || date < earliest ? date : earliest;
      }, null);
      const rangeStart = from || earliestTransaction || to;
      const dayCount = Math.max(1, Math.ceil((to.getTime() - rangeStart.getTime()) / 86400000) + 1);
      const categories = [...grouped.entries()]
        .map(([name, amount]) => ({ category: name, amount: vnd(amount), share_percent: total > 0 ? Math.round(amount / total * 1000) / 10 : 0 }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 20);
      const report = {
        currency: "VND",
        period: from_date || to_date ? "custom" : period,
        from_date: (from || (rows.length ? new Date((rows[rows.length - 1] as any).date) : to)).toISOString(),
        to_date: to.toISOString(),
        transaction_count: rows.length,
        total_expenses: vnd(total),
        average_per_day: vnd(total / dayCount),
        top_categories: categories
      };
      return {
        structuredContent: report,
        content: [{ type: "text", text: `Tổng chi: ${report.total_expenses.toLocaleString("vi-VN")} ₫ trong ${dayCount} ngày; ${rows.length} giao dịch.` }]
      };
    }
  );

  server.registerTool(
    "list_budgets",
    {
      title: "Ngân sách và mức sử dụng",
      description: "Liệt kê ngân sách của tài khoản, số đã chi, hạn mức còn lại và tỷ lệ sử dụng. Hữu ích khi người dùng hỏi danh mục nào sắp vượt ngân sách.",
      inputSchema: {
        month: z.number().int().min(1).max(12).optional(),
        year: z.number().int().min(2000).max(2100).optional()
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: READ_AUTH_META
    },
    async ({ month, year }) => {
      await dbConnect();
      const now = new Date();
      const targetMonth = month || now.getMonth() + 1;
      const targetYear = year || now.getFullYear();
      const budgets = await Budget.find({ user_id: userId, month: targetMonth, year: targetYear }).lean();
      const categoryIds = [...new Set(budgets.map((budget: any) => String(budget.category_id)))];
      const categories = await Category.find({ user_id: userId, _id: { $in: categoryIds } }).select("name").lean();
      const categoryMap = new Map(categories.map((category: any) => [String(category._id), category.name]));
      const start = new Date(targetYear, targetMonth - 1, 1);
      const end = new Date(targetYear, targetMonth, 1);
      const transactions = await Transaction.find({ user_id: userId, type: "Expense", date: { $gte: start, $lt: end } }).select("amount category wallet_id date").lean();
      const items = budgets.map((budget: any) => {
        const categoryName = categoryMap.get(String(budget.category_id)) || "Danh mục đã xoá";
        const spent = transactions.filter((tx: any) =>
          tx.category === categoryName &&
          (!budget.wallet_id || String(tx.wallet_id) === String(budget.wallet_id)) &&
          (!budget.start_date || new Date(tx.date) >= new Date(budget.start_date)) &&
          (!budget.end_date || new Date(tx.date) <= new Date(budget.end_date))
        ).reduce((sum: number, tx: any) => sum + Number(tx.amount || 0), 0);
        const limit = Number(budget.limit_amount || 0);
        return {
          id: String(budget._id),
          category: categoryName,
          period: budget.period || "Monthly",
          limit: vnd(limit),
          spent: vnd(spent),
          remaining: vnd(limit - spent),
          used_percent: limit > 0 ? Math.round(spent / limit * 1000) / 10 : 0,
          status: spent >= limit ? "over_budget" : spent >= limit * 0.8 ? "near_limit" : "on_track"
        };
      });
      return {
        structuredContent: { month: targetMonth, year: targetYear, budgets: items },
        content: [{ type: "text", text: `Có ${items.length} ngân sách trong ${targetMonth}/${targetYear}.` }]
      };
    }
  );

  server.registerTool(
    "list_savings_plans",
    {
      title: "Kế hoạch tiết kiệm",
      description: "Liệt kê khoản tiết kiệm, tiền gốc, số tiền dự kiến khi đáo hạn, lãi ước tính và số ngày còn lại. Không coi kế hoạch là tiền đã thực nhận.",
      inputSchema: { status: z.enum(["upcoming", "matured", "all"]).optional() },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: READ_AUTH_META
    },
    async ({ status = "all" }) => {
      await dbConnect();
      const rows = await SavingPlan.find({ user_id: userId }).sort({ maturity_date: 1 }).lean();
      const now = new Date();
      const filtered = rows.filter((item: any) => {
        const matured = new Date(item.maturity_date) < now;
        return status === "all" || (status === "matured" ? matured : !matured);
      });
      const walletIds = [...new Set(filtered.map((item: any) => String(item.wallet_id)))];
      const wallets = await Wallet.find({ user_id: userId, _id: { $in: walletIds } }).select("name").lean();
      const walletMap = new Map(wallets.map((wallet: any) => [String(wallet._id), wallet.name]));
      const plans = filtered.map((item: any) => ({
        id: String(item._id),
        name: item.name,
        wallet: walletMap.get(String(item.wallet_id)) || "Ví không xác định",
        principal: vnd(item.principal),
        maturity_amount: vnd(item.maturity_amount),
        expected_interest: Math.max(0, vnd(item.maturity_amount) - vnd(item.principal)),
        maturity_date: new Date(item.maturity_date).toISOString(),
        days_remaining: daysUntilSafe(new Date(item.maturity_date)),
        status: new Date(item.maturity_date) < now ? "matured_date_passed" : "upcoming"
      }));
      return {
        structuredContent: { count: plans.length, plans },
        content: [{ type: "text", text: `Có ${plans.length} kế hoạch tiết kiệm phù hợp.` }]
      };
    }
  );

  server.registerTool(
    "list_wallets",
    {
      title: "Danh sách ví",
      description: "Liệt kê các ví thuộc tài khoản đang kết nối cùng số dư hiện tại và loại ví.",
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: READ_AUTH_META
    },
    async () => {
      await dbConnect();
      const wallets = await Wallet.find({ user_id: userId }).select("name type balance").sort({ createdAt: 1 }).lean();
      const result = wallets.map((wallet: any) => ({
        id: String(wallet._id), name: wallet.name, type: wallet.type, balance: vnd(wallet.balance)
      }));
      return { structuredContent: { currency: "VND", wallets: result }, content: [{ type: "text", text: `Tìm thấy ${result.length} ví.` }] };
    }
  );

  server.registerTool(
    "list_categories",
    {
      title: "Danh mục thu chi",
      description: "Liệt kê danh mục thu nhập và chi tiêu hiện có của tài khoản, bao gồm ID để dùng khi tạo ngân sách hoặc giao dịch.",
      inputSchema: { type: z.enum(["Income", "Expense"]).optional() },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: READ_AUTH_META
    },
    async ({ type }) => {
      await dbConnect();
      const query: any = { user_id: userId };
      if (type) query.type = type;
      const categories = await Category.find(query).sort({ type: 1, name: 1 }).lean();
      const result = categories.map((item: any) => ({ id: String(item._id), name: item.name, type: item.type }));
      return { structuredContent: { categories: result }, content: [{ type: "text", text: `Có ${result.length} danh mục.` }] };
    }
  );

  server.registerTool(
    "create_transaction",
    {
      title: "Tạo giao dịch (cần xác nhận)",
      description: "Tạo giao dịch thu, chi hoặc chuyển ví. CHỈ gọi sau khi người dùng đã xem và xác nhận rõ nội dung, số tiền, ngày, danh mục và ví. Phải đặt confirm=true; nếu chưa được xác nhận thì không gọi. Giao dịch cập nhật số dư ví trong cùng transaction DB.",
      inputSchema: {
        type: z.enum(["Income", "Expense", "Transfer"]),
        amount: z.number().positive().max(1000000000000),
        wallet_id: z.string().min(1),
        transfer_to_wallet_id: z.string().optional(),
        category: z.string().min(1).max(80),
        description: z.string().max(500).optional(),
        date: z.string().optional(),
        confirm: z.literal(true)
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      _meta: WRITE_AUTH_META
    },
    async ({ type, amount, wallet_id, transfer_to_wallet_id, category, description = "", date, confirm }) => {
      const permissionError = writeScopeError(grantedScopes);
      if (permissionError) return permissionError;
      if (confirm !== true) return { content: [{ type: "text", text: "Cần người dùng xác nhận trước khi tạo giao dịch." }], isError: true };
      if (!mongoose.Types.ObjectId.isValid(wallet_id) ||
          (type === "Transfer" && (!transfer_to_wallet_id || !mongoose.Types.ObjectId.isValid(transfer_to_wallet_id) || transfer_to_wallet_id === wallet_id))) {
        return { content: [{ type: "text", text: "ID ví không hợp lệ." }], isError: true };
      }
      const transactionDate = date ? new Date(date) : new Date();
      if (Number.isNaN(transactionDate.getTime())) return { content: [{ type: "text", text: "Ngày giao dịch không hợp lệ." }], isError: true };
      await dbConnect();
      const ownerId = new mongoose.Types.ObjectId(userId);
      if (type !== "Transfer") {
        const categoryExists = await Category.exists({ user_id: ownerId, name: category, type });
        if (!categoryExists) return { content: [{ type: "text", text: "Danh mục không tồn tại hoặc không đúng loại giao dịch. Hãy gọi list_categories." }], isError: true };
      }
      const session = await mongoose.startSession();
      let created: any = null;
      try {
        await session.withTransaction(async () => {
          const source = await Wallet.findOne({ _id: wallet_id, user_id: ownerId }).session(session);
          if (!source) throw new Error("SOURCE_WALLET_NOT_FOUND");
          await initializeWalletBalance(source, session);
          let destination: any = null;
          if (type === "Transfer") {
            destination = await Wallet.findOne({ _id: transfer_to_wallet_id, user_id: ownerId }).session(session);
            if (!destination) throw new Error("DESTINATION_WALLET_NOT_FOUND");
            await initializeWalletBalance(destination, session);
          }
          const delta = type === "Income" ? amount : -amount;
          await Wallet.updateOne({ _id: source._id, user_id: ownerId }, { $inc: { balance: delta } }, { session });
          if (destination) await Wallet.updateOne({ _id: destination._id, user_id: ownerId }, { $inc: { balance: amount } }, { session });
          const [record] = await Transaction.create([{
            user_id: ownerId,
            wallet_id: source._id,
            transfer_to_wallet_id: destination?._id || null,
            type,
            amount,
            category: type === "Transfer" ? "Chuyển tiền" : category,
            description: description.slice(0, 500),
            date: transactionDate
          }], { session });
          created = record;
        });
      } finally {
        await session.endSession();
      }
      return {
        structuredContent: { id: String(created._id), type, amount: vnd(amount), category: type === "Transfer" ? "Chuyển tiền" : category, date: transactionDate.toISOString(), status: "created" },
        content: [{ type: "text", text: `Đã tạo ${type === "Income" ? "khoản thu" : type === "Expense" ? "khoản chi" : "giao dịch chuyển ví"} ${vnd(amount).toLocaleString("vi-VN")} ₫ sau khi được xác nhận.` }]
      };
    }
  );

  server.registerTool(
    "create_wallet",
    {
      title: "Tạo ví (cần xác nhận)",
      description: "Tạo ví tiền mặt, ngân hàng hoặc ví điện tử. Chỉ gọi sau khi người dùng xác nhận tên, loại ví và số dư ban đầu.",
      inputSchema: {
        name: z.string().min(1).max(80),
        type: z.enum(["Cash", "Bank", "E-wallet"]),
        opening_balance: z.number().min(0).max(1000000000000),
        confirm: z.literal(true)
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      _meta: WRITE_AUTH_META
    },
    async ({ name, type, opening_balance, confirm }) => {
      const permissionError = writeScopeError(grantedScopes);
      if (permissionError) return permissionError;
      if (confirm !== true) return { content: [{ type: "text", text: "Cần người dùng xác nhận trước khi tạo ví." }], isError: true };
      await dbConnect();
      const wallet = await Wallet.create({
        user_id: new mongoose.Types.ObjectId(userId),
        name: name.trim(),
        type,
        opening_balance,
        balance: opening_balance
      });
      return {
        structuredContent: { id: String(wallet._id), name: wallet.name, type: wallet.type, balance: vnd(wallet.balance) },
        content: [{ type: "text", text: `Đã tạo ví "${wallet.name}" với số dư ban đầu ${vnd(wallet.balance).toLocaleString("vi-VN")} ₫.` }]
      };
    }
  );

  server.registerTool(
    "create_budget",
    {
      title: "Tạo ngân sách (cần xác nhận)",
      description: "Tạo ngân sách chi tiêu cho một danh mục. Chỉ gọi sau khi người dùng xác nhận danh mục, hạn mức, thời gian và ví (nếu có).",
      inputSchema: {
        category_id: z.string().min(1),
        limit_amount: z.number().positive().max(1000000000000),
        period: z.enum(["Weekly", "Monthly", "Quarterly", "Yearly"]),
        start_date: z.string(),
        end_date: z.string(),
        wallet_id: z.string().optional(),
        confirm: z.literal(true)
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      _meta: WRITE_AUTH_META
    },
    async ({ category_id, limit_amount, period, start_date, end_date, wallet_id, confirm }) => {
      const permissionError = writeScopeError(grantedScopes);
      if (permissionError) return permissionError;
      if (confirm !== true) return { content: [{ type: "text", text: "Cần người dùng xác nhận trước khi tạo ngân sách." }], isError: true };
      if (!mongoose.Types.ObjectId.isValid(category_id) || (wallet_id && !mongoose.Types.ObjectId.isValid(wallet_id))) {
        return { content: [{ type: "text", text: "ID danh mục hoặc ví không hợp lệ." }], isError: true };
      }
      const start = new Date(start_date);
      const end = new Date(end_date);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
        return { content: [{ type: "text", text: "Khoảng thời gian ngân sách không hợp lệ." }], isError: true };
      }
      await dbConnect();
      const ownerId = new mongoose.Types.ObjectId(userId);
      const category = await Category.findOne({ _id: category_id, user_id: ownerId, type: "Expense" }).lean();
      if (!category) return { content: [{ type: "text", text: "Danh mục chi tiêu không thuộc tài khoản này." }], isError: true };
      if (wallet_id && !(await Wallet.exists({ _id: wallet_id, user_id: ownerId }))) {
        return { content: [{ type: "text", text: "Ví không thuộc tài khoản này." }], isError: true };
      }
      const budget = await Budget.create({
        user_id: ownerId,
        category_id: new mongoose.Types.ObjectId(category_id),
        ...(wallet_id ? { wallet_id: new mongoose.Types.ObjectId(wallet_id) } : {}),
        limit_amount,
        period,
        start_date: start,
        end_date: end,
        month: start.getMonth() + 1,
        year: start.getFullYear()
      });
      return {
        structuredContent: { id: String(budget._id), category: category.name, limit_amount: vnd(limit_amount), period, start_date: start.toISOString(), end_date: end.toISOString() },
        content: [{ type: "text", text: `Đã tạo ngân sách ${category.name}: ${vnd(limit_amount).toLocaleString("vi-VN")} ₫.` }]
      };
    }
  );

  server.registerTool(
    "create_savings_plan",
    {
      title: "Tạo kế hoạch tiết kiệm (cần xác nhận)",
      description: "Lưu kế hoạch tiết kiệm gắn với một ví. Chỉ gọi sau khi người dùng xác nhận tên, ví, tiền gốc, số tiền dự kiến đáo hạn và ngày đáo hạn. Không tự động chuyển tiền.",
      inputSchema: {
        name: z.string().min(1).max(80),
        wallet_id: z.string().min(1),
        principal: z.number().positive().max(1000000000000),
        maturity_amount: z.number().positive().max(1000000000000),
        maturity_date: z.string(),
        confirm: z.literal(true)
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      _meta: WRITE_AUTH_META
    },
    async ({ name, wallet_id, principal, maturity_amount, maturity_date, confirm }) => {
      const permissionError = writeScopeError(grantedScopes);
      if (permissionError) return permissionError;
      if (confirm !== true) return { content: [{ type: "text", text: "Cần người dùng xác nhận trước khi tạo kế hoạch tiết kiệm." }], isError: true };
      if (!mongoose.Types.ObjectId.isValid(wallet_id) || maturity_amount < principal) {
        return { content: [{ type: "text", text: "Ví không hợp lệ hoặc số tiền đáo hạn nhỏ hơn tiền gốc." }], isError: true };
      }
      const maturity = new Date(maturity_date);
      if (Number.isNaN(maturity.getTime())) return { content: [{ type: "text", text: "Ngày đáo hạn không hợp lệ." }], isError: true };
      await dbConnect();
      const ownerId = new mongoose.Types.ObjectId(userId);
      if (!(await Wallet.exists({ _id: wallet_id, user_id: ownerId }))) {
        return { content: [{ type: "text", text: "Ví không thuộc tài khoản này." }], isError: true };
      }
      const plan = await SavingPlan.create({
        user_id: ownerId,
        wallet_id: new mongoose.Types.ObjectId(wallet_id),
        name: name.trim(),
        principal,
        maturity_amount,
        maturity_date: maturity
      });
      return {
        structuredContent: { id: String(plan._id), name: plan.name, principal: vnd(principal), maturity_amount: vnd(maturity_amount), expected_interest: vnd(maturity_amount - principal), maturity_date: maturity.toISOString() },
        content: [{ type: "text", text: `Đã lưu kế hoạch tiết kiệm "${plan.name}". Đây chỉ là kế hoạch, không có tiền nào được chuyển.` }]
      };
    }
  );

  server.registerTool(
    "update_transaction",
    {
      title: "Sửa giao dịch (cần xác nhận)",
      description: "Cập nhật giao dịch đã có và điều chỉnh số dư các ví liên quan trong transaction DB. Chỉ gọi sau khi người dùng xác nhận toàn bộ giá trị mới. Phải đặt confirm=true.",
      inputSchema: {
        transaction_id: z.string().min(1),
        type: z.enum(["Income", "Expense", "Transfer"]),
        amount: z.number().positive().max(1000000000000),
        wallet_id: z.string().min(1),
        transfer_to_wallet_id: z.string().optional(),
        category: z.string().min(1).max(80),
        description: z.string().max(500).optional(),
        date: z.string(),
        confirm: z.literal(true)
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      _meta: WRITE_AUTH_META
    },
    async ({ transaction_id, type, amount, wallet_id, transfer_to_wallet_id, category, description = "", date, confirm }) => {
      const permissionError = writeScopeError(grantedScopes);
      if (permissionError) return permissionError;
      if (confirm !== true) return { content: [{ type: "text", text: "Cần người dùng xác nhận trước khi sửa giao dịch." }], isError: true };
      if (![transaction_id, wallet_id].every(mongoose.Types.ObjectId.isValid) ||
          (type === "Transfer" && (!transfer_to_wallet_id || !mongoose.Types.ObjectId.isValid(transfer_to_wallet_id) || transfer_to_wallet_id === wallet_id))) {
        return { content: [{ type: "text", text: "ID giao dịch hoặc ví không hợp lệ." }], isError: true };
      }
      const transactionDate = new Date(date);
      if (Number.isNaN(transactionDate.getTime())) return { content: [{ type: "text", text: "Ngày giao dịch không hợp lệ." }], isError: true };
      await dbConnect();
      const ownerId = new mongoose.Types.ObjectId(userId);
      if (type !== "Transfer" && !(await Category.exists({ user_id: ownerId, name: category, type }))) {
        return { content: [{ type: "text", text: "Danh mục không tồn tại hoặc không đúng loại." }], isError: true };
      }
      const session = await mongoose.startSession();
      let updated: any = null;
      try {
        await session.withTransaction(async () => {
          const tx = await Transaction.findOne({ _id: transaction_id, user_id: ownerId }).session(session);
          if (!tx) throw new Error("TRANSACTION_NOT_FOUND");
          const effects = new Map<string, number>();
          const add = (wallet: string, delta: number) => effects.set(wallet, (effects.get(wallet) || 0) + delta);
          const applyOld = (item: any, factor: number) => {
            const amountValue = Number(item.amount) * factor;
            if (item.type === "Income") add(String(item.wallet_id), amountValue);
            else if (item.type === "Expense") add(String(item.wallet_id), -amountValue);
            else if (item.type === "Transfer") {
              add(String(item.wallet_id), -amountValue);
              if (item.transfer_to_wallet_id) add(String(item.transfer_to_wallet_id), amountValue);
            }
          };
          applyOld(tx, -1);
          const replacement = {
            type,
            amount,
            wallet_id: new mongoose.Types.ObjectId(wallet_id),
            transfer_to_wallet_id: type === "Transfer" ? new mongoose.Types.ObjectId(transfer_to_wallet_id!) : null
          };
          applyOld(replacement, 1);
          for (const [id, delta] of effects) {
            if (!delta) continue;
            const wallet = await Wallet.findOne({ _id: id, user_id: ownerId }).session(session);
            if (!wallet) throw new Error("WALLET_NOT_FOUND");
            await initializeWalletBalance(wallet, session);
            await Wallet.updateOne({ _id: id, user_id: ownerId }, { $inc: { balance: delta } }, { session });
          }
          tx.type = type;
          tx.amount = amount;
          tx.wallet_id = new mongoose.Types.ObjectId(wallet_id);
          tx.transfer_to_wallet_id = type === "Transfer" ? new mongoose.Types.ObjectId(transfer_to_wallet_id!) : null;
          tx.category = type === "Transfer" ? "Chuyển tiền" : category;
          tx.description = description.slice(0, 500);
          tx.date = transactionDate;
          await tx.save({ session });
          updated = tx;
        });
      } finally {
        await session.endSession();
      }
      return {
        structuredContent: { id: String(updated._id), type, amount: vnd(amount), category: updated.category, date: transactionDate.toISOString(), status: "updated" },
        content: [{ type: "text", text: `Đã cập nhật giao dịch ${String(updated._id)} và đồng bộ số dư ví.` }]
      };
    }
  );

  server.registerTool(
    "delete_transaction",
    {
      title: "Xóa giao dịch (cần xác nhận)",
      description: "Xóa một giao dịch và hoàn nguyên chính xác ảnh hưởng của giao dịch đó lên số dư các ví. Chỉ gọi sau khi người dùng xác nhận rõ ID/mô tả giao dịch. Phải đặt confirm=true.",
      inputSchema: {
        transaction_id: z.string().min(1),
        confirm: z.literal(true)
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      _meta: WRITE_AUTH_META
    },
    async ({ transaction_id, confirm }) => {
      const permissionError = writeScopeError(grantedScopes);
      if (permissionError) return permissionError;
      if (confirm !== true) return { content: [{ type: "text", text: "Cần người dùng xác nhận trước khi xóa giao dịch." }], isError: true };
      if (!mongoose.Types.ObjectId.isValid(transaction_id)) return { content: [{ type: "text", text: "ID giao dịch không hợp lệ." }], isError: true };
      await dbConnect();
      const ownerId = new mongoose.Types.ObjectId(userId);
      const session = await mongoose.startSession();
      let deleted: any = null;
      try {
        await session.withTransaction(async () => {
          const tx = await Transaction.findOne({ _id: transaction_id, user_id: ownerId }).session(session);
          if (!tx) throw new Error("TRANSACTION_NOT_FOUND");
          const effects = new Map<string, number>();
          const amount = Number(tx.amount);
          if (tx.type === "Income") effects.set(String(tx.wallet_id), -amount);
          else if (tx.type === "Expense") effects.set(String(tx.wallet_id), amount);
          else if (tx.type === "Transfer") {
            effects.set(String(tx.wallet_id), amount);
            if (tx.transfer_to_wallet_id) effects.set(String(tx.transfer_to_wallet_id), -amount);
          }
          for (const [id, delta] of effects) {
            const wallet = await Wallet.findOne({ _id: id, user_id: ownerId }).session(session);
            if (!wallet) throw new Error("WALLET_NOT_FOUND");
            await initializeWalletBalance(wallet, session);
            await Wallet.updateOne({ _id: id, user_id: ownerId }, { $inc: { balance: delta } }, { session });
          }
          deleted = { id: String(tx._id), type: tx.type, amount: vnd(tx.amount), description: tx.description || "", date: new Date(tx.date).toISOString() };
          await Transaction.deleteOne({ _id: tx._id, user_id: ownerId }).session(session);
        });
      } finally {
        await session.endSession();
      }
      return {
        structuredContent: { ...deleted, status: "deleted" },
        content: [{ type: "text", text: `Đã xóa giao dịch ${deleted.description || deleted.id} và hoàn nguyên số dư ví.` }]
      };
    }
  );

  return server;
}

function daysUntilSafe(date: Date): number {
  return Math.ceil((date.getTime() - Date.now()) / 86400000);
}

function authChallengeResponse(message: string) {
  return NextResponse.json(
    { error: "unauthorized", message },
    {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer resource_metadata="${FINFUTURE_ORIGIN}/.well-known/oauth-protected-resource", scope="${MCP_SCOPE} ${MCP_WRITE_SCOPE}"`,
        "Cache-Control": "no-store"
      }
    }
  );
}

export async function POST(req: Request) {
  const identity = verifyMcpAccessToken(req.headers.get("authorization"));
  if (!identity) return authChallengeResponse("Connect your FinFuture account to use FinFuture Copilot.");

  try {
    await dbConnect();
    if (!mongoose.Types.ObjectId.isValid(identity.userId) || !mongoose.Types.ObjectId.isValid(identity.grantId) || !(await User.exists({ _id: identity.userId })) || !(await McpAllowedUser.exists({ _id: identity.grantId, owner_user_id: identity.userId, enabled: true }))) {
      return authChallengeResponse("The linked FinFuture account could not be found. Please reconnect.");
    }
    const server = await buildServer(identity.userId, identity.scope);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      maxRequestBodySize: 1024 * 1024
    });
    await server.connect(transport);
    return await transport.handleRequest(req);
  } catch (error) {
    console.error("FinFuture MCP request failed:", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export async function GET() {
  return new NextResponse("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}

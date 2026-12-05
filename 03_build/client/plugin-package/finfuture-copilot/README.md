# FinFuture Copilot

Private ChatGPT plugin connected to the user's FinFuture account.

- MCP: https://finfuture-five.vercel.app/api/mcp
- Transport: Streamable HTTP
- Authentication: OAuth 2.1 authorization code + PKCE, with dynamic client registration
- Scopes: finfuture:read and finfuture:write

Read tools provide profile, wallets, transactions, categories, spending analysis, budgets, savings plans and overall financial summaries.

Write tools cover selected transaction, wallet, budget and savings-plan operations. Each operation requires a per-action confirmation in the assistant workflow and a confirm=true argument. The API rejects write calls when the token lacks finfuture:write.

No credentials or session tokens are packaged.

import { NextResponse } from "next/server";
import { FINFUTURE_ORIGIN, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from "@/lib/mcp-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    resource: MCP_RESOURCE,
    authorization_servers: [FINFUTURE_ORIGIN],
    scopes_supported: [MCP_SCOPE, MCP_WRITE_SCOPE],
    bearer_methods_supported: ["header"]
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}

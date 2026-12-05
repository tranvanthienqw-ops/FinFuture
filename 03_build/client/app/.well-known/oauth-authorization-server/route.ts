import { NextResponse } from "next/server";
import { FINFUTURE_ORIGIN, MCP_SCOPE, MCP_WRITE_SCOPE } from "@/lib/mcp-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    issuer: FINFUTURE_ORIGIN,
    authorization_endpoint: FINFUTURE_ORIGIN + "/oauth/authorize",
    token_endpoint: FINFUTURE_ORIGIN + "/oauth/token",
    registration_endpoint: FINFUTURE_ORIGIN + "/oauth/register",
    revocation_endpoint: FINFUTURE_ORIGIN + "/oauth/revoke",
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: [MCP_SCOPE, MCP_WRITE_SCOPE],
    client_id_metadata_document_supported: false,
    authorization_response_iss_parameter_supported: false
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}

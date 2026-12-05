import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import OAuthClient from "@/models/OAuthClient";
import { MCP_SCOPE, MCP_WRITE_SCOPE, randomOpaqueToken } from "@/lib/mcp-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSafeRedirectUri(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return false;
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const redirectUris = Array.isArray(body.redirect_uris)
      ? body.redirect_uris.filter((value: unknown): value is string => typeof value === "string")
      : [];
    if (redirectUris.length < 1 || redirectUris.length > 10 || redirectUris.some((uri: string) => !isSafeRedirectUri(uri))) {
      return NextResponse.json({ error: "invalid_redirect_uri", error_description: "One or more redirect URIs are invalid." }, { status: 400 });
    }

    const grantTypes = Array.isArray(body.grant_types) ? body.grant_types : ["authorization_code", "refresh_token"];
    const responseTypes = Array.isArray(body.response_types) ? body.response_types : ["code"];
    if (!grantTypes.includes("authorization_code") || !responseTypes.includes("code") ||
        grantTypes.some((value: unknown) => !["authorization_code", "refresh_token"].includes(String(value)))) {
      return NextResponse.json({ error: "invalid_client_metadata" }, { status: 400 });
    }
    if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== "none") {
      return NextResponse.json({ error: "invalid_client_metadata", error_description: "Only public clients using PKCE are supported." }, { status: 400 });
    }

    await dbConnect();
    const clientId = "finfuture_" + randomOpaqueToken(24);
    const clientName = typeof body.client_name === "string" ? body.client_name.trim().slice(0, 100) : "FinFuture Copilot client";
    await OAuthClient.create({
      client_id: clientId,
      client_name: clientName || "FinFuture Copilot client",
      redirect_uris: [...new Set(redirectUris)],
      grant_types: ["authorization_code", ...(grantTypes.includes("refresh_token") ? ["refresh_token"] : [])],
      response_types: ["code"],
      token_endpoint_auth_method: "none"
    });

    return NextResponse.json({
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: clientName || "FinFuture Copilot client",
      redirect_uris: [...new Set(redirectUris)],
      grant_types: ["authorization_code", ...(grantTypes.includes("refresh_token") ? ["refresh_token"] : [])],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: `${MCP_SCOPE} ${MCP_WRITE_SCOPE}`
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("OAuth client registration failed:", error);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

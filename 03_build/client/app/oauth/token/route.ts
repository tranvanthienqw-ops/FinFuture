import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import OAuthClient from "@/models/OAuthClient";
import OAuthAuthorizationCode from "@/models/OAuthAuthorizationCode";
import OAuthRefreshToken from "@/models/OAuthRefreshToken";
import McpAllowedUser from "@/models/McpAllowedUser";
import {
  constantTimeEqual,
  issueMcpAccessToken,
  MCP_RESOURCE,
  MCP_SCOPE,
  randomOpaqueToken,
  sha256
} from "@/lib/mcp-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };
const tokenError = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });

async function issueTokenPair(input: { userId: string; clientId: string; scope: string; resource: string; grantId: string }) {
  const accessToken = issueMcpAccessToken(input);
  const refreshToken = randomOpaqueToken(48);
  await OAuthRefreshToken.create({
    token_hash: sha256(refreshToken),
    client_id: input.clientId,
    user_id: input.userId,
    allowed_user_id: input.grantId,
    scope: input.scope,
    resource: input.resource,
    expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000)
  });
  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: 900,
    refresh_token: refreshToken,
    scope: input.scope
  };
}

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    const params = new URLSearchParams(raw);
    const grantType = params.get("grant_type") || "";
    const clientId = params.get("client_id") || "";
    const resource = params.get("resource") || "";

    if (!clientId || resource !== MCP_RESOURCE) return tokenError("invalid_request");
    await dbConnect();
    const client = await OAuthClient.findOne({ client_id: clientId }).lean();
    if (!client || client.token_endpoint_auth_method !== "none") return tokenError("invalid_client", 401);

    if (grantType === "authorization_code") {
      const code = params.get("code") || "";
      const redirectUri = params.get("redirect_uri") || "";
      const verifier = params.get("code_verifier") || "";
      if (!code || !redirectUri || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return tokenError("invalid_request");

      const codeHash = sha256(code);
      const record = await OAuthAuthorizationCode.findOne({
        code_hash: codeHash,
        client_id: clientId,
        redirect_uri: redirectUri,
        resource,
        consumed_at: null,
        expires_at: { $gt: new Date() }
      });
      if (!record || !record.allowed_user_id || !(await McpAllowedUser.exists({ _id: record.allowed_user_id, owner_user_id: record.user_id, enabled: true }))) return tokenError("invalid_grant");

      const verifierChallenge = sha256(verifier);
      if (!constantTimeEqual(verifierChallenge, record.code_challenge)) return tokenError("invalid_grant");

      const consumed = await OAuthAuthorizationCode.updateOne(
        { _id: record._id, consumed_at: null, expires_at: { $gt: new Date() } },
        { $set: { consumed_at: new Date() } }
      );
      if (consumed.modifiedCount !== 1) return tokenError("invalid_grant");

      const result = await issueTokenPair({
        userId: String(record.user_id),
        clientId,
        grantId: String(record.allowed_user_id),
        scope: record.scope,
        resource
      });
      return NextResponse.json(result, { headers: noStore });
    }

    if (grantType === "refresh_token") {
      const refreshToken = params.get("refresh_token") || "";
      if (!refreshToken) return tokenError("invalid_request");
      const tokenHash = sha256(refreshToken);
      const record = await OAuthRefreshToken.findOne({
        token_hash: tokenHash,
        client_id: clientId,
        resource,
        used_at: null,
        revoked_at: null,
        expires_at: { $gt: new Date() }
      });
      if (!record || !record.allowed_user_id || !(await McpAllowedUser.exists({ _id: record.allowed_user_id, owner_user_id: record.user_id, enabled: true }))) return tokenError("invalid_grant");

      const consumed = await OAuthRefreshToken.updateOne(
        { _id: record._id, used_at: null, revoked_at: null, expires_at: { $gt: new Date() } },
        { $set: { used_at: new Date() } }
      );
      if (consumed.modifiedCount !== 1) return tokenError("invalid_grant");

      const result = await issueTokenPair({
        userId: String(record.user_id),
        clientId,
        grantId: String(record.allowed_user_id),
        scope: record.scope,
        resource
      });
      return NextResponse.json(result, { headers: noStore });
    }

    return tokenError("unsupported_grant_type");
  } catch (error) {
    console.error("OAuth token exchange failed:", error);
    return tokenError("server_error", 500);
  }
}

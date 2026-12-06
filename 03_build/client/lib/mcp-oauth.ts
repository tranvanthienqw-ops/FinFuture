import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";

const configuredOrigin = (process.env.FINFUTURE_APP_ORIGIN || "https://finfuture-five.vercel.app").trim();
export const FINFUTURE_ORIGIN = configuredOrigin.replace(/\/$/, "");
export const MCP_RESOURCE = FINFUTURE_ORIGIN + "/api/mcp";
export const MCP_SCOPE = "finfuture:read";
export const MCP_WRITE_SCOPE = "finfuture:write";
export const OAUTH_ISSUER = FINFUTURE_ORIGIN;

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("base64url");
}

export function randomOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function constantTimeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not configured");
  return secret;
}

export function issueMcpAccessToken(input: {
  userId: string;
  clientId: string;
  scope: string;
  resource: string;
  grantId: string;
}): string {
  return jwt.sign(
    {
      token_use: "finfuture_mcp_access",
      client_id: input.clientId,
      scope: input.scope,
      resource: input.resource,
      grant_id: input.grantId
    },
    getJwtSecret(),
    {
      algorithm: "HS256",
      subject: input.userId,
      issuer: OAUTH_ISSUER,
      audience: input.resource,
      expiresIn: "15m"
    }
  );
}

export type McpIdentity = {
  userId: string;
  clientId: string;
  scope: string;
  grantId: string;
};

export function verifyMcpAccessToken(authorization: string | null): McpIdentity | null {
  if (!authorization || !/^Bearer\s+/i.test(authorization)) return null;
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token || token.length > 8192) return null;

  try {
    const payload = jwt.verify(token, getJwtSecret(), {
      algorithms: ["HS256"],
      issuer: OAUTH_ISSUER,
      audience: MCP_RESOURCE
    });
    if (!payload || typeof payload !== "object") return null;
    if (payload.token_use !== "finfuture_mcp_access") return null;
    if (typeof payload.sub !== "string" || typeof payload.client_id !== "string") return null;
    if (typeof payload.scope !== "string" || !payload.scope.split(/\s+/).includes(MCP_SCOPE)) return null;
    if (payload.resource !== MCP_RESOURCE || typeof payload.grant_id !== "string") return null;
    return { userId: payload.sub, clientId: payload.client_id, scope: payload.scope, grantId: payload.grant_id };
  } catch {
    return null;
  }
}

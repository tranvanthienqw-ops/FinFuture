import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  issueMcpAccessToken,
  MCP_RESOURCE,
  MCP_SCOPE,
  MCP_WRITE_SCOPE,
  verifyMcpAccessToken
} from "@/lib/mcp-oauth";

describe("FinFuture MCP OAuth access tokens", () => {
  const originalSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = "unit-test-only-secret-with-sufficient-entropy";
  });

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  it("issues a short-lived token for the linked user and client", () => {
    const token = issueMcpAccessToken({
      userId: "507f1f77bcf86cd799439011",
      clientId: "test-client",
      scope: MCP_SCOPE + " " + MCP_WRITE_SCOPE,
      resource: MCP_RESOURCE
    });

    expect(verifyMcpAccessToken("Bearer " + token)).toEqual({
      userId: "507f1f77bcf86cd799439011",
      clientId: "test-client",
      scope: MCP_SCOPE + " " + MCP_WRITE_SCOPE
    });
  });

  it("preserves read-only scope without granting write scope", () => {
    const token = issueMcpAccessToken({
      userId: "507f1f77bcf86cd799439011",
      clientId: "read-only-client",
      scope: MCP_SCOPE,
      resource: MCP_RESOURCE
    });

    const identity = verifyMcpAccessToken("Bearer " + token);
    expect(identity?.scope.split(/\s+/)).toEqual([MCP_SCOPE]);
    expect(identity?.scope.split(/\s+/)).not.toContain(MCP_WRITE_SCOPE);
  });

  it("rejects missing, malformed and wrong-resource tokens", () => {
    expect(verifyMcpAccessToken(null)).toBeNull();
    expect(verifyMcpAccessToken("Bearer not-a-jwt")).toBeNull();

    const wrongResourceToken = issueMcpAccessToken({
      userId: "507f1f77bcf86cd799439011",
      clientId: "test-client",
      scope: MCP_SCOPE,
      resource: "https://wrong.example/mcp"
    });
    expect(verifyMcpAccessToken("Bearer " + wrongResourceToken)).toBeNull();
  });
});

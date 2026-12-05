import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import OAuthRefreshToken from "@/models/OAuthRefreshToken";
import { sha256 } from "@/lib/mcp-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const params = new URLSearchParams(await req.text());
    const token = params.get("token") || "";
    if (token) {
      await dbConnect();
      await OAuthRefreshToken.updateOne(
        { token_hash: sha256(token), revoked_at: null },
        { $set: { revoked_at: new Date() } }
      );
    }
    return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("OAuth token revocation failed:", error);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import OAuthClient from "@/models/OAuthClient";
import OAuthAuthorizationCode from "@/models/OAuthAuthorizationCode";
import McpAllowedUser from "@/models/McpAllowedUser";
import {
  FINFUTURE_ORIGIN,
  MCP_RESOURCE,
  MCP_SCOPE,
  MCP_WRITE_SCOPE,
  randomOpaqueToken,
  sha256,
  constantTimeEqual
} from "@/lib/mcp-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AuthorizationRequest = {
  client_id: string;
  redirect_uri: string;
  state: string;
  resource: string;
  scope: string;
  code_challenge: string;
  code_challenge_method: string;
};

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi-VN");
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character] || character);
}

function readParams(source: URLSearchParams | FormData): AuthorizationRequest {
  const read = (key: string) => String(source.get(key) || "");
  return {
    client_id: read("client_id"),
    redirect_uri: read("redirect_uri"),
    state: read("state"),
    resource: read("resource"),
    scope: read("scope"),
    code_challenge: read("code_challenge"),
    code_challenge_method: read("code_challenge_method")
  };
}

function errorPage(message: string, status = 400) {
  const body = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FinFuture Copilot</title><body style="margin:0;background:#0f172a;color:#e5edf8;font:16px system-ui;display:grid;min-height:100vh;place-items:center"><main style="max-width:480px;padding:28px;border:1px solid #334155;border-radius:18px;background:#172338"><h1 style="margin-top:0">Không thể kết nối FinFuture</h1><p>${escapeHtml(message)}</p><a style="color:#9ab6ff" href="/">Quay lại FinFuture</a></main></body></html>`;
  return new NextResponse(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

async function validateRequest(params: AuthorizationRequest) {
  if (!params.client_id || !params.redirect_uri || !params.state ||
      params.resource !== MCP_RESOURCE || params.scope.split(/\s+/).indexOf(MCP_SCOPE) === -1 ||
      params.scope.split(/\s+/).some((scope) => ![MCP_SCOPE, MCP_WRITE_SCOPE].includes(scope)) ||
      params.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(params.code_challenge)) {
    return null;
  }
  await dbConnect();
  const client = await OAuthClient.findOne({ client_id: params.client_id }).lean();
  if (!client || !client.redirect_uris.includes(params.redirect_uri)) return null;
  return client;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const params = readParams(url.searchParams);
  const client = await validateRequest(params);
  if (!client) return errorPage("Yêu cầu cấp quyền không hợp lệ hoặc ứng dụng không được đăng ký.");

  const hiddenFields = Object.entries({ ...params, response_type: "code" })
    .map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`)
    .join("");
  const name = escapeHtml(client.client_name || "ChatGPT");
  const username = "Tài khoản FinFuture được chủ sở hữu chia sẻ";
  const requestedScopes = params.scope.split(/\s+/).filter(Boolean);
  const scopeItems = [
    ...(requestedScopes.includes(MCP_SCOPE) ? ["Xem số dư ví, giao dịch và báo cáo"] : []),
    ...(requestedScopes.includes(MCP_WRITE_SCOPE) ? ["Tạo, sửa hoặc xóa dữ liệu sau khi bạn xác nhận từng thao tác"] : [])
  ].map((item) => `<li>${item}</li>`).join("");
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>Kết nối FinFuture Copilot</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;padding:18px;box-sizing:border-box;background:#0f172a;color:#e5edf8;font:16px system-ui"><main style="width:100%;max-width:480px;box-sizing:border-box;padding:26px;border:1px solid #334155;border-radius:20px;background:#172338;box-shadow:0 16px 40px #0005"><div style="font-size:12px;font-weight:800;letter-spacing:.14em;color:#91aaff">FINFUTURE COPILOT</div><h1 style="font-size:25px;margin:10px 0">Kết nối tài khoản tài chính?</h1><p style="color:#bac7db;line-height:1.6"><b style="color:#fff">${name}</b> muốn truy cập tài khoản FinFuture của bạn.</p><div style="padding:14px;border-radius:13px;background:#101c30;border:1px solid #34445d"><div style="font-size:12px;color:#9aacc6">TÀI KHOẢN FINFUTURE</div><b>${username}</b><div style="margin-top:14px;font-size:12px;color:#9aacc6">QUYỀN ỨNG DỤNG YÊU CẦU</div><ul style="margin:8px 0 0;padding-left:20px;line-height:1.8">${scopeItems}</ul><p style="margin:12px 0 0;font-size:12px;color:#9aacc6">Mỗi thay đổi dữ liệu vẫn cần xác nhận riêng trong cuộc trò chuyện.</p></div><form method="post" action="/oauth/authorize" style="display:grid;gap:10px;margin-top:20px">${hiddenFields}<label style="font-size:13px;color:#bac7db">Tên đã được chủ tài khoản cho phép<input required name="mcp_user_name" autocomplete="name" style="display:block;box-sizing:border-box;width:100%;margin-top:6px;padding:12px;border-radius:10px;border:1px solid #475569;background:#101c30;color:#fff" placeholder="Ví dụ: Tran Van Thien"></label><label style="font-size:13px;color:#bac7db">Email được cấp quyền<input required type="email" name="mcp_user_email" autocomplete="email" style="display:block;box-sizing:border-box;width:100%;margin-top:6px;padding:12px;border-radius:10px;border:1px solid #475569;background:#101c30;color:#fff" placeholder="Email đã được chủ tài khoản thêm"></label><label style="font-size:13px;color:#bac7db">Mã truy cập riêng<input required type="password" name="mcp_access_key" autocomplete="off" style="display:block;box-sizing:border-box;width:100%;margin-top:6px;padding:12px;border-radius:10px;border:1px solid #475569;background:#101c30;color:#fff" placeholder="Dán mã truy cập do chủ tài khoản cung cấp"></label><div style="display:flex;gap:10px;margin-top:8px"><button name="decision" value="deny" style="flex:1;padding:13px;border:1px solid #475569;border-radius:12px;background:transparent;color:#d3deed;font-weight:700">Từ chối</button><button name="decision" value="allow" style="flex:1;padding:13px;border:0;border-radius:12px;background:#3968d8;color:white;font-weight:800">Cho phép kết nối</button></div></form><p style="margin:16px 0 0;text-align:center;color:#8092ad;font-size:11px">Bạn có thể ngắt kết nối bất kỳ lúc nào bằng cách thu hồi quyền ứng dụng.</p></main></body></html>`;
  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const params = readParams(form);
    const decision = String(form.get("decision") || "deny");
    const client = await validateRequest(params);
    if (!client) return errorPage("Yêu cầu cấp quyền không hợp lệ hoặc ứng dụng không được đăng ký.");

    const redirectTo = new URL(params.redirect_uri);
    if (decision !== "allow") {
      redirectTo.searchParams.set("error", "access_denied");
      redirectTo.searchParams.set("state", params.state);
      return NextResponse.redirect(redirectTo, { status: 303 });
    }

    const requesterName = String(form.get("mcp_user_name") || "").trim();
    const requesterEmail = normalizeEmail(String(form.get("mcp_user_email") || ""));
    const accessKey = String(form.get("mcp_access_key") || "").trim();
    if (!requesterName || !requesterEmail || requesterName.length > 80 || requesterEmail.length > 254 || accessKey.length < 32 || accessKey.length > 256) {
      return errorPage("Vui lòng nhập đúng tên và email đã được chủ tài khoản cấp quyền.", 403);
    }

    await dbConnect();
    const candidates = await McpAllowedUser.find({ email: requesterEmail, enabled: true }).select("name email owner_user_id").select("+access_key_hash").lean();
    const allowedUser = candidates.find((candidate: any) =>
      normalizeName(String(candidate.name)) === normalizeName(requesterName) &&
      typeof candidate.access_key_hash === "string" &&
      constantTimeEqual(candidate.access_key_hash, sha256(accessKey))
    );
    if (!allowedUser) {
      return errorPage("Tên hoặc email chưa được chủ tài khoản FinFuture cấp quyền, hoặc quyền truy cập đã bị khóa.", 403);
    }

    const code = randomOpaqueToken(32);
    await OAuthAuthorizationCode.create({
      code_hash: sha256(code),
      client_id: params.client_id,
      user_id: allowedUser.owner_user_id,
      allowed_user_id: allowedUser._id,
      redirect_uri: params.redirect_uri,
      code_challenge: params.code_challenge,
      scope: params.scope.split(/\s+/).filter((scope) => [MCP_SCOPE, MCP_WRITE_SCOPE].includes(scope)).join(" "),
      resource: MCP_RESOURCE,
      expires_at: new Date(Date.now() + 90 * 1000)
    });

    redirectTo.searchParams.set("code", code);
    redirectTo.searchParams.set("state", params.state);
    return NextResponse.redirect(redirectTo, { status: 303 });
  } catch (error) {
    console.error("OAuth authorization failed:", error);
    return errorPage("Không thể hoàn tất việc cấp quyền. Vui lòng thử lại.", 500);
  }
}

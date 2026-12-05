import * as webpush from "web-push";

let configured = false;

function configure() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  if (!configured) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "mailto:support@finfuture.app",
      publicKey,
      privateKey
    );
    configured = true;
  }
  return true;
}

export function getVapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY || "";
}

export async function sendWebPush(subscription: Record<string, unknown>, payload: Record<string, unknown>) {
  if (!configure()) throw new Error("Web Push chưa được cấu hình trên máy chủ.");
  return webpush.sendNotification(subscription as any, JSON.stringify(payload), { TTL: 60 * 60 });
}

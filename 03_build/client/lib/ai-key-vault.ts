import crypto from "node:crypto";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";

type Provider = "gemini" | "groq";

function encryptionKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET must be configured to encrypt AI API keys.");
  return crypto.createHash("sha256").update(secret + ":finfuture-ai-key-v1").digest();
}

export function encryptAiKey(value: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(".");
}

export function decryptAiKey(value: string) {
  const [ivText, tagText, encryptedText] = value.split(".");
  if (!ivText || !tagText || !encryptedText) throw new Error("Stored AI key has an invalid format.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64"));
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64")), decipher.final()]).toString("utf8");
}

export async function getStoredAiKey(userId: string, provider: Provider): Promise<string> {
  await dbConnect();
  const user = await User.findById(userId).select("ai_keys").lean() as any;
  const encrypted = user?.ai_keys?.[provider];
  if (typeof encrypted !== "string" || !encrypted) return "";
  return decryptAiKey(encrypted);
}

export async function saveStoredAiKey(userId: string, provider: Provider, apiKey: string) {
  await dbConnect();
  await User.updateOne({ _id: userId }, { $set: { [`ai_keys.${provider}`]: encryptAiKey(apiKey) } });
}

export async function deleteStoredAiKey(userId: string, provider: Provider) {
  await dbConnect();
  await User.updateOne({ _id: userId }, { $unset: { [`ai_keys.${provider}`]: 1 } });
}

import { invalidateReferenceData } from "./reference-data-cache";

export type AppSignal =
  | { domain: "transaction"; action: "voice_started" | "voice_transcribed" | "ai_parsed" | "saved" | "updated" | "deleted"; transactionId?: string; provider?: string }
  | { domain: "wallet"; action: "created" | "deleted"; walletId?: string }
  | { domain: "navigation"; action: "opened"; destination: string }
  | { domain: "ai"; action: "request_started" | "request_succeeded" | "request_failed"; feature: "transaction" | "assistant" | "investment" };

export function emitAppSignal(signal: AppSignal) {
  if (typeof window === "undefined") return;
  if (signal.domain === "transaction" || signal.domain === "wallet") invalidateReferenceData("/api/wallets");
  window.dispatchEvent(new CustomEvent<AppSignal>("finfuture:signal", { detail: signal }));
}

export function subscribeAppSignals(listener: (signal: AppSignal) => void) {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => listener((event as CustomEvent<AppSignal>).detail);
  window.addEventListener("finfuture:signal", handler);
  return () => window.removeEventListener("finfuture:signal", handler);
}

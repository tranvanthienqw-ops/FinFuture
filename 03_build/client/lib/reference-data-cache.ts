const CACHE_TTL_MS = 90_000;
type CacheEntry = { value: unknown; expiresAt: number };
const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<unknown>>();

function cacheKey(path: string) {
  const userId = typeof window !== "undefined" ? window.localStorage.getItem("finfuture_user_id") || "anonymous" : "server";
  return userId + ":" + path;
}

export async function fetchCachedJson<T>(path: string, init?: RequestInit): Promise<T> {
  const key = cacheKey(path);
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now) return cached.value as T;
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;

  const request = fetch(path, { ...init, cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) throw new Error("Request failed: " + response.status);
      const value = await response.json() as T;
      cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
      return value;
    })
    .finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

export function invalidateReferenceData(...paths: string[]) {
  const suffixes = paths.length ? paths : ["/api/wallets", "/api/categories"];
  for (const key of cache.keys()) {
    if (suffixes.some((path) => key.endsWith(":" + path))) cache.delete(key);
  }
}

export function clearReferenceDataCache() {
  cache.clear();
  pending.clear();
}

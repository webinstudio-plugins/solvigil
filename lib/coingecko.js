const BASE_URL = "https://pro-api.coingecko.com/api/v3";
const cache = new Map();

function getApiKey() {
  const key = process.env.COINGECKO_PRO_API_KEY;
  if (!key) throw new Error("Missing COINGECKO_PRO_API_KEY environment variable.");
  return key.trim();
}

export async function cgFetch(path, ttlMs = 45_000) {
  const now = Date.now();
  const hit = cache.get(path);
  if (hit && now - hit.ts < ttlMs) {
    return {
      data: hit.data,
      cached: true,
      fetchedAt: new Date(hit.ts).toISOString(),
      latencyMs: 1,
      endpoint: path,
    };
  }
  const t0 = Date.now();
  const res = await fetch(`${BASE_URL}${path}`, {
    signal: AbortSignal.timeout(13000),
    headers: { "x-cg-pro-api-key": getApiKey(), accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`CoinGecko request failed (${res.status})`);
  }
  const data = await res.json();
  const latencyMs = Math.max(1, Date.now() - t0);
  if (cache.size >= 256) cache.delete(cache.keys().next().value);
  cache.set(path, { data, ts: Date.now() });
  return {
    data,
    cached: false,
    fetchedAt: new Date().toISOString(),
    latencyMs,
    endpoint: path,
  };
}

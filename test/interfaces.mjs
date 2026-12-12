import assert from "node:assert/strict";
import { evaluateTradeGuard, evaluateTreasuryPolicy, KNOWN_TOKENS } from "../lib/agent-engine.js";
import { runMission } from "../lib/agent-missions.js";
import mcp from "../api/mcp.js";
import action from "../api/actions-guard.js";

const healthy = {
  symbol: "SOL", orderUsd: 1000, bestPoolReserveUsd: 2_000_000, bestPoolVol24h: 20_000_000,
  poolPriceUsd: 60, refPriceUsd: 60, gtScore: 75, top10HolderPct: 42, recentBuySharePct: 50,
};
for (const key of ["poolPriceUsd", "refPriceUsd", "gtScore", "top10HolderPct", "recentBuySharePct"]) {
  const g = evaluateTradeGuard({ ...healthy, [key]: null });
  assert.equal(g.decision, "CAUTION");
  assert.equal(g.checks.length, 5);
  assert.equal(g.checks.filter(c => c.status === "WARN").length, 1);
  if (key.endsWith("PriceUsd")) assert.equal(g.priceGapPct, null);
}
for (const [orderUsd, decision] of [[1_000, "APPROVE"], [50_000, "CAUTION"], [250_000, "BLOCK"]]) {
  assert.equal(evaluateTradeGuard({ ...healthy, orderUsd }).decision, decision);
}
const policy = evaluateTreasuryPolicy({
  totalValueUsd: 100,
  holdings: [{ mint: "impostor", symbol: "USDC", valueUsd: 100 }, { mint: "other", valueUsd: null }],
});
assert.equal(policy.stablePct, 0);
assert.equal(policy.pricedCount, 1);
assert.equal(policy.holdings[1].sharePct, null);
assert.equal(evaluateTreasuryPolicy({ holdings: [], totalValueUsd: 0 }).status, "INCOMPLETE");
assert.equal(evaluateTreasuryPolicy({
  holdings: [{ mint: KNOWN_TOKENS.USDC.mint, valueUsd: 100 }, { mint: "x", valueUsd: null }],
  totalValueUsd: 100,
}).status, "INCOMPLETE");

const headers = { host: "localhost:3114" };
const call = async (body, extra = {}, handler = mcp) => {
  const res = { statusCode: 200, setHeader() {}, end(raw) { this.json = raw ? JSON.parse(raw) : null; } };
  await handler({ method: "POST", body, headers, ...extra }, res);
  return res;
};
const rpc = (method, params) => ({ jsonrpc: "2.0", id: 2, method, params });
assert.equal((await call(rpc("initialize", { protocolVersion: "2025-06-18" }))).json.result.protocolVersion, "2025-06-18");
assert.equal((await call({ jsonrpc: "2.0", method: "notifications/initialized" })).statusCode, 202);
const schema = (await call(rpc("tools/list"))).json.result.tools;
assert.equal(schema.length, 3);
assert.ok(schema.every(t => t.annotations.readOnlyHint));
for (const args of [{}, { query: "SOL", orderUsd: -1 }, { query: "SOL", url: "forbidden" }]) {
  assert.equal((await call(rpc("tools/call", { name: schema[0].name, arguments: args }))).json.error.code, -32602);
}
assert.equal((await call(rpc("ping"), { headers: { ...headers, origin: "https://other.invalid" } })).statusCode, 403);
assert.equal((await call("bad json")).json.error.code, -32700);
assert.equal((await call(rpc("unsupported"))).json.error.code, -32601);

// Mock only these unit tests. Quote-side SOL must use its own price and reverse base-side trade direction.
const mint = KNOWN_TOKENS.SOL.mint;
const base = KNOWN_TOKENS.USDC.mint;
process.env.COINGECKO_PRO_API_KEY = "offline-fixture";
globalThis.fetch = async url => {
  let data;
  if (url.includes("/pools?")) data = [{
    attributes: { address: "test", name: "USDC / SOL", reserve_in_usd: "2000000", base_token_price_usd: "1", quote_token_price_usd: "60" },
    relationships: { base_token: { data: { id: "solana_" + base } }, quote_token: { data: { id: "solana_" + mint } } },
  }];
  else if (url.includes("/info")) data = { attributes: { gt_score: 90 } };
  else if (url.includes("/top_holders")) data = { attributes: { holders: [{ percentage: 30 }] } };
  else if (url.includes("/trades")) data = [{ attributes: { kind: "sell", volume_in_usd: "2000" } }];
  else if (url.includes("token_price/")) data = { attributes: { token_prices: { [mint]: "60" } } };
  else throw new Error("Unexpected upstream");
  return Response.json({ data });
};
const result = await runMission("dd", { query: mint, orderUsd: 250_000 }, { headers });
assert.equal(result.guard.decision, "BLOCK");
assert.equal(result.guard.priceGapPct, 0);
assert.equal(result.primaryPool.priceUsd, 60);
assert.equal(result.tradeFlow.buySharePct, 100);
assert.equal(result.links.jupiter, null);
const url = "/api/actions/guard?query=SOL&orderUsd=250000";
const get = (await call(null, { method: "GET", url }, action)).json;
assert.ok(get.title.includes("BLOCK"));
assert.equal(get.links.actions[0].type, "external-link");
const post = (await call({}, { url }, action)).json;
assert.ok(post.externalLink.includes(mint));
assert.ok(!JSON.stringify([get, post]).includes("jup.ag"));
const m = await call(rpc("tools/call", { name: schema[0].name, arguments: { query: "SOL", orderUsd: 250000 } }));
assert.equal(m.json.result.structuredContent.guard.decision, "BLOCK");
console.log("PASS missing evidence, size thresholds, treasury coverage, quote tokens, Actions and MCP");

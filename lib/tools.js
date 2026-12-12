const pct = { type: "number", minimum: 0, maximum: 100 };
const tool = (name, description, properties, required = []) => ({
  name, description,
  inputSchema: { type: "object", properties, required, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true, idempotentHint: true },
});

export const tools = {
  dd: tool("solana_token_due_diligence_and_trade_guard",
    "Evaluate five rules for a hypothetical Solana order. Returns a verdict, memo and timestamped CoinGecko source trace. No quotes or execution.",
    { query: { type: "string", minLength: 1, maxLength: 128, description: "Solana mint (preferred) or symbol" },
      orderUsd: { type: "number", minimum: 100, default: 10000 } }, ["query"]),
  movers: tool("solana_why_did_it_move_scout",
    "Inspect Solana trending pools, turnover, buy and sell counts and market benchmarks from CoinGecko. Signals do not establish causation.", {}),
  treasury: tool("solana_treasury_policy_watchdog",
    "Read native SOL and SPL balances by public address. Test the priced portion against two user-defined limits. No transaction is built or signed.",
    { address: { type: "string", pattern: "^[1-9A-HJ-NP-Za-km-z]{32,44}$", description: "Public Solana wallet address" },
      minStablePct: { ...pct, default: 30 }, maxSingleAssetPct: { ...pct, default: 50 } }, ["address"]),
};

export function acceptsArgs({ inputSchema: schema }, args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return false;
  if (schema.required.some(k => !Object.hasOwn(args, k))) return false;
  return Object.entries(args).every(([key, value]) => {
    if (!Object.hasOwn(schema.properties, key)) return false;
    const p = schema.properties[key];
    if (p.type === "number") return Number.isFinite(value) && value >= p.minimum && (p.maximum == null || value <= p.maximum);
    return typeof value === "string" && value.trim().length >= (p.minLength ?? 1)
      && value.length <= (p.maxLength ?? 128) && (!p.pattern || new RegExp(p.pattern).test(value));
  });
}

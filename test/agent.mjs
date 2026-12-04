import assert from "node:assert/strict";
import { evaluateTradeGuard, evaluateTreasuryPolicy } from "../lib/agent-engine.js";

// 1. Healthy deep pool -> APPROVE
const gPass = evaluateTradeGuard({
  symbol: "SOL",
  orderUsd: 10_000,
  bestPoolReserveUsd: 50_000_000,
  bestPoolVol24h: 120_000_000,
  poolPriceUsd: 68.1,
  refPriceUsd: 68.0,
  gtScore: 92,
  top10HolderPct: 24,
  recentBuySharePct: 54,
  poolAgeDays: 420,
});
assert.equal(gPass.decision, "APPROVE");

// 2. Shallow risky pool -> BLOCK
const gBlock = evaluateTradeGuard({
  symbol: "RUGX",
  orderUsd: 10_000,
  bestPoolReserveUsd: 8_000,
  bestPoolVol24h: 4_000,
  poolPriceUsd: 1.15,
  refPriceUsd: 1.0,
  gtScore: 28,
  top10HolderPct: 91,
  recentBuySharePct: 18,
  poolAgeDays: 0.4,
});
assert.equal(gBlock.decision, "BLOCK");

// 3. Treasury policy breach detection
const tBreach = evaluateTreasuryPolicy({
  totalValueUsd: 100_000,
  minStablePct: 30,
  maxSingleAssetPct: 50,
  holdings: [
    { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", valueUsd: 85_000 },
    { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", valueUsd: 15_000 },
  ],
});
assert.equal(tBreach.status, "REBALANCE_NEEDED");
assert.equal(tBreach.breaches.length, 2);
assert.ok(tBreach.proposals.length >= 1);

console.log("ALL SOLVIGIL AGENT TESTS PASSED:", {
  passDecision: gPass.decision,
  blockDecision: gBlock.decision,
  treasuryBreaches: tBreach.breaches.length,
});

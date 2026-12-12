export const KNOWN_TOKENS = {
  SOL: { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", name: "Solana" },
  USDC: { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin" },
  USDT: { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT", name: "Tether USD" },
  JUP: { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter" },
  BONK: { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", name: "Bonk" },
  WIF: { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF", name: "dogwifhat" },
  PYTH: { mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", symbol: "PYTH", name: "Pyth Network" },
  RAY: { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", symbol: "RAY", name: "Raydium" },
  JITOSOL: { mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", symbol: "JitoSOL", name: "Jito Staked SOL" },
  MSOL: { mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", symbol: "mSOL", name: "Marinade SOL" },
  CRCLX: { mint: "XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1", symbol: "CRCLx", name: "Circle xStock" },
  NVDAX: { mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", symbol: "NVDAx", name: "NVIDIA xStock" },
};

export const STABLE_MINTS = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
]);

export function fmtCompactUsd(n) {
  const v = Number(n) || 0;
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${a.toFixed(a && a < 100 ? 2 : 0)}`;
}

export function estimateImpactPct(orderUsd, reserveUsd) {
  const o = Math.max(0, Number(orderUsd) || 0);
  const r = Math.max(0, Number(reserveUsd) || 0);
  if (o === 0) return 0;
  if (r <= 0) return 100;
  return Number(((o / (r / 2 + o)) * 100).toFixed(3));
}

export function evaluateTradeGuard({
  symbol,
  orderUsd,
  bestPoolReserveUsd,
  bestPoolVol24h,
  poolPriceUsd,
  refPriceUsd,
  gtScore,
  top10HolderPct,
  recentBuySharePct,
  poolAgeDays,
}) {
  const impactPct = estimateImpactPct(orderUsd, bestPoolReserveUsd);
  const priceGapPct = refPriceUsd > 0 && poolPriceUsd > 0
    ? Number((Math.abs((poolPriceUsd - refPriceUsd) / refPriceUsd) * 100).toFixed(2))
    : null;
  const checks = [];
  function check(id, label, sourceId, status, detail) {
    checks.push({ id, label, sourceId, status, detail });
  }

  const liquidityStatus = bestPoolReserveUsd < 25_000 || impactPct >= 5 ? "FAIL"
    : bestPoolReserveUsd < 150_000 || impactPct >= 1.5 ? "WARN" : "PASS";
  check("liquidity", "Execution Liquidity", "CG-1", liquidityStatus,
    bestPoolReserveUsd > 0
      ? `${fmtCompactUsd(bestPoolReserveUsd)} pool · ${fmtCompactUsd(bestPoolVol24h)} 24h volume · ${impactPct.toFixed(2)}% estimated impact for ${fmtCompactUsd(orderUsd)}. Blocks at 5% or below $25K in reserves.`
      : "No positive pool reserve. Impact cannot be verified.");
  check("price_gap", "Pool vs. Reference Spot", "CG-5",
    priceGapPct === null ? "WARN" : priceGapPct >= 4 ? "FAIL" : priceGapPct >= 1.2 ? "WARN" : "PASS",
    priceGapPct === null ? "Missing pool price or reference spot. No spread calculated."
      : `Pool quote differs from CoinGecko spot by ${priceGapPct}%. Warning at 1.2%, block at 4%.`);
  check("gt_security", "Token Security (GT Score)", "CG-2",
    !Number.isFinite(gtScore) ? "WARN" : gtScore < 45 ? "FAIL" : gtScore < 65 ? "WARN" : "PASS",
    Number.isFinite(gtScore) ? `CoinGecko GT Score ${gtScore}/100. Warning below 65, block below 45.`
      : "CoinGecko did not return a GT Score for this mint.");
  check("whales", "Top-10 Holder Concentration", "CG-3",
    !Number.isFinite(top10HolderPct) || top10HolderPct >= 60 ? "WARN" : "PASS",
    Number.isFinite(top10HolderPct) ? `Top holders account for ${top10HolderPct.toFixed(1)}% of supply. Warning at 60%.`
      : "Holder distribution unavailable.");
  check("flow", "Onchain Trade Flow", "CG-4",
    !Number.isFinite(recentBuySharePct) || recentBuySharePct < 35 ? "WARN" : "PASS",
    Number.isFinite(recentBuySharePct) ? `Buy volume ${recentBuySharePct.toFixed(1)}% · sell volume ${(100 - recentBuySharePct).toFixed(1)}% of sampled swaps over $250. Warning below 35% buys.`
      : "No classified trade volume returned for this pool.");

  const blocks = checks.filter(c => c.status === "FAIL");
  const warnings = checks.filter(c => c.status === "WARN");
  const decision = blocks.length ? "BLOCK" : warnings.length ? "CAUTION" : "APPROVE";
  // Solve 0.01 = order / (reserve / 2 + order). Preserve the original API field name.
  const maxSafeTradeUsd = bestPoolReserveUsd > 0 ? Math.floor(bestPoolReserveUsd / 198) : 0;
  const memo = [
    {
      heading: "Guard verdict",
      text: `${fmtCompactUsd(orderUsd)} ${symbol} scenario. ` + (blocks.length
        ? `Blocked by ${blocks.map(c => c.label).join(", ")}. No Jupiter handoff.`
        : warnings.length ? `Review ${warnings.map(c => c.label).join(", ")}.`
        : "All five rules passed.") + " This model does not simulate or submit a trade.",
      citations: [...new Set((blocks.length || warnings.length ? [...blocks, ...warnings] : checks).map(c => c.sourceId))],
    },
    {
      heading: "Pool and sample coverage",
      text: [
        Number.isFinite(poolAgeDays) ? `Pool age ${poolAgeDays} days` : "Pool age unknown",
        Number.isFinite(top10HolderPct) ? `top holders ${top10HolderPct.toFixed(1)}% of supply` : "holder data unavailable",
        Number.isFinite(recentBuySharePct) ? `buyers ${recentBuySharePct.toFixed(1)}% of sampled volume` : "trade flow unavailable",
      ].join(" · ") + ".",
      citations: ["CG-1", "CG-3", "CG-4"],
    },
  ];

  return {
    decision,
    impactPct,
    priceGapPct,
    maxSafeTradeUsd,
    checks,
    memo,
  };
}

export function evaluateTreasuryPolicy({ holdings, totalValueUsd, minStablePct = 30, maxSingleAssetPct = 50 }) {
  const safeTotal = Math.max(0, Number(totalValueUsd) || 0);
  let stableUsd = 0;
  let largestNonStable = null;

  const enriched = (holdings || []).map((h) => {
    const isStable = STABLE_MINTS.has(h.mint);
    const sharePct = safeTotal > 0 && Number.isFinite(h.valueUsd)
      ? Number(((h.valueUsd / safeTotal) * 100).toFixed(1)) : null;
    if (sharePct !== null) {
      if (isStable) stableUsd += h.valueUsd;
      else if (!largestNonStable || h.valueUsd > largestNonStable.valueUsd) {
        largestNonStable = { ...h, sharePct };
      }
    }
    return { ...h, sharePct, isStable };
  });

  const stablePct = safeTotal > 0 ? Number(((stableUsd / safeTotal) * 100).toFixed(1)) : null;
  const pricedCount = enriched.filter(h => Number.isFinite(h.valueUsd)).length;
  const breaches = [];
  const proposals = [];

  if (safeTotal > 0 && stableUsd < minStablePct / 100 * safeTotal) {
    const shortfallUsd = Number((minStablePct / 100 * safeTotal - stableUsd).toFixed(2));
    breaches.push({
      rule: `Stablecoin Runway ≥ ${minStablePct}%`,
      actual: `${stablePct}%`,
      severity: "HIGH",
      detail: `Treasury holds ${fmtCompactUsd(stableUsd)} in stables (${stablePct}%), short by ${fmtCompactUsd(shortfallUsd)} against your ${minStablePct}% runway floor.`,
      sourceId: "RPC-1",
    });
    if (largestNonStable && largestNonStable.valueUsd > 0) {
      proposals.push({
        action: `Swap ${fmtCompactUsd(Math.min(shortfallUsd, largestNonStable.valueUsd * 0.5))} of ${largestNonStable.symbol} → USDC`,
        rationale: `Models progress toward the ${minStablePct}% floor using the largest priced non-stable holding.`,
        jupiterUrl: `https://jup.ag/swap/${largestNonStable.mint}-EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
      });
    }
  }

  if (largestNonStable && largestNonStable.valueUsd > maxSingleAssetPct / 100 * safeTotal) {
    const trimUsd = Number((largestNonStable.valueUsd - maxSingleAssetPct / 100 * safeTotal).toFixed(2));
    breaches.push({
      rule: `Max Single Volatile Asset ≤ ${maxSingleAssetPct}%`,
      actual: `${largestNonStable.symbol} ${largestNonStable.sharePct}%`,
      severity: "MEDIUM",
      detail: `${largestNonStable.symbol} concentration (${largestNonStable.sharePct}%) exceeds policy cap (${maxSingleAssetPct}%) by ${fmtCompactUsd(trimUsd)}.`,
      sourceId: "CG-1",
    });
    proposals.push({
      action: `Trim ${fmtCompactUsd(trimUsd)} of ${largestNonStable.symbol} → USDC`,
      rationale: `Models a standalone change to meet the ${maxSingleAssetPct}% policy cap.`,
      jupiterUrl: `https://jup.ag/swap/${largestNonStable.mint}-EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
    });
  }

  return {
    status: breaches.length ? "REBALANCE_NEEDED"
      : safeTotal > 0 && pricedCount === enriched.length ? "COMPLIANT" : "INCOMPLETE",
    pricedCount,
    stableUsd: Number(stableUsd.toFixed(2)),
    stablePct,
    minStablePct,
    maxSingleAssetPct,
    largestNonStable,
    breaches,
    proposals,
    holdings: enriched,
  };
}

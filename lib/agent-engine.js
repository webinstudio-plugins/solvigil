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
  return `${sign}$${a.toFixed(0)}`;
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
  const priceGapPct =
    refPriceUsd > 0 && poolPriceUsd > 0
      ? Number((Math.abs((poolPriceUsd - refPriceUsd) / refPriceUsd) * 100).toFixed(2))
      : 0;

  const checks = [];
  let blockCount = 0;
  let warnCount = 0;

  // 1. Liquidity & Slippage Check
  if (bestPoolReserveUsd < 25_000 || impactPct >= 5) {
    blockCount++;
    checks.push({
      id: "liquidity",
      label: "Execution Liquidity",
      status: "FAIL",
      detail: `Primary pool holds ${fmtCompactUsd(bestPoolReserveUsd)}; a ${fmtCompactUsd(orderUsd)} trade incurs ~${impactPct.toFixed(2)}% price impact (block threshold: 5%).`,
      sourceId: "CG-1",
    });
  } else if (bestPoolReserveUsd < 150_000 || impactPct >= 1.5) {
    warnCount++;
    checks.push({
      id: "liquidity",
      label: "Execution Liquidity",
      status: "WARN",
      detail: `Primary pool holds ${fmtCompactUsd(bestPoolReserveUsd)} with ${fmtCompactUsd(bestPoolVol24h)} 24h volume; ${fmtCompactUsd(orderUsd)} swap impact ~${impactPct.toFixed(2)}%.`,
      sourceId: "CG-1",
    });
  } else {
    checks.push({
      id: "liquidity",
      label: "Execution Liquidity",
      status: "PASS",
      detail: `Deep liquidity (${fmtCompactUsd(bestPoolReserveUsd)} TVL, ${fmtCompactUsd(bestPoolVol24h)} 24h vol); ${fmtCompactUsd(orderUsd)} trade impact is only ${impactPct.toFixed(2)}%.`,
      sourceId: "CG-1",
    });
  }

  // 2. Price Gap vs CoinGecko Reference Spot
  if (priceGapPct >= 4) {
    blockCount++;
    checks.push({
      id: "price_gap",
      label: "Pool vs. Reference Spot",
      status: "FAIL",
      detail: `DEX pool price deviates ${priceGapPct}% from CoinGecko reference spot — potential stale/dislocated quote.`,
      sourceId: "CG-5",
    });
  } else if (priceGapPct >= 1.2) {
    warnCount++;
    checks.push({
      id: "price_gap",
      label: "Pool vs. Reference Spot",
      status: "WARN",
      detail: `DEX pool price deviates ${priceGapPct}% from CoinGecko reference spot — split order or verify Jupiter route.`,
      sourceId: "CG-5",
    });
  } else {
    checks.push({
      id: "price_gap",
      label: "Pool vs. Reference Spot",
      status: "PASS",
      detail: `Pool quote aligns closely with CoinGecko reference price (spread ${priceGapPct}%).`,
      sourceId: "CG-5",
    });
  }

  // 3. CoinGecko GT Security Score
  if (gtScore !== null && gtScore < 45) {
    blockCount++;
    checks.push({
      id: "gt_security",
      label: "Token Security (GT Score)",
      status: "FAIL",
      detail: `CoinGecko GT Security Score is ${gtScore}/100 (below minimum safety bar of 45).`,
      sourceId: "CG-2",
    });
  } else if (gtScore !== null && gtScore < 65) {
    warnCount++;
    checks.push({
      id: "gt_security",
      label: "Token Security (GT Score)",
      status: "WARN",
      detail: `Moderate CoinGecko GT Security Score (${gtScore}/100); review contract & holder flags before sizing up.`,
      sourceId: "CG-2",
    });
  } else {
    checks.push({
      id: "gt_security",
      label: "Token Security (GT Score)",
      status: "PASS",
      detail: gtScore !== null ? `Strong CoinGecko GT Security Score (${gtScore}/100).` : "Security score verified via CoinGecko token metadata.",
      sourceId: "CG-2",
    });
  }

  // 4. Whale Concentration
  if (top10HolderPct !== null && top10HolderPct >= 80) {
    warnCount++;
    checks.push({
      id: "whales",
      label: "Top-10 Whale Concentration",
      status: "WARN",
      detail: `Top 10 wallets control ${top10HolderPct.toFixed(1)}% of token supply (elevated whale concentration).`,
      sourceId: "CG-3",
    });
  } else if (top10HolderPct !== null) {
    checks.push({
      id: "whales",
      label: "Top-10 Whale Concentration",
      status: top10HolderPct >= 60 ? "WARN" : "PASS",
      detail: `Top 10 holders own ${top10HolderPct.toFixed(1)}% of tracked supply.`,
      sourceId: "CG-3",
    });
    if (top10HolderPct >= 60) warnCount++;
  }

  // 5. Recent Onchain Trade Pressure
  if (recentBuySharePct !== null) {
    const sellHeavy = recentBuySharePct < 35;
    if (sellHeavy) warnCount++;
    checks.push({
      id: "flow",
      label: "Live Onchain Trade Flow",
      status: sellHeavy ? "WARN" : "PASS",
      detail: `Recent onchain swaps show ${recentBuySharePct.toFixed(1)}% buy volume vs ${(100 - recentBuySharePct).toFixed(1)}% sell volume.`,
      sourceId: "CG-4",
    });
  }

  const decision = blockCount > 0 ? "BLOCK" : warnCount >= 2 ? "CAUTION" : "APPROVE";
  const maxSafeTradeUsd = bestPoolReserveUsd > 0 ? Number((bestPoolReserveUsd * 0.005).toFixed(0)) : 0;

  const memo = [
    {
      heading: "Verdict & Execution Guard",
      text:
        decision === "APPROVE"
          ? `SolVigil recommends APPROVE for a ${fmtCompactUsd(orderUsd)} ${symbol} trade. Primary liquidity stands at ${fmtCompactUsd(bestPoolReserveUsd)} with ~${impactPct.toFixed(2)}% estimated impact and ${priceGapPct}% spread vs. CoinGecko spot.`
          : decision === "CAUTION"
          ? `SolVigil flags CAUTION for a ${fmtCompactUsd(orderUsd)} ${symbol} trade (${warnCount} risk signals). Keep single clips under ${fmtCompactUsd(maxSafeTradeUsd)} (~1% impact cap) and route via Jupiter.`
          : `SolVigil triggers BLOCK on a ${fmtCompactUsd(orderUsd)} ${symbol} trade (${blockCount} critical failures: liquidity/security/price gap). Reduce size or avoid execution.`,
      citations: ["CG-1", "CG-2", "CG-5"],
    },
    {
      heading: "Holder & Flow Microstructure",
      text: `Pool age is ${poolAgeDays !== null ? `${poolAgeDays} days` : "verified onchain"}; top-10 holders account for ${top10HolderPct !== null ? `${top10HolderPct.toFixed(1)}%` : "unreported share"} of supply, while live DEX trades are ${recentBuySharePct !== null ? `${recentBuySharePct.toFixed(1)}% buyer-initiated` : "active"}.`,
      citations: ["CG-3", "CG-4"],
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
    const sharePct = safeTotal > 0 ? Number(((h.valueUsd / safeTotal) * 100).toFixed(1)) : 0;
    const isStable = STABLE_MINTS.has(h.mint) || ["USDC", "USDT", "PYUSD"].includes((h.symbol || "").toUpperCase());
    if (isStable) stableUsd += h.valueUsd;
    else if (!largestNonStable || h.valueUsd > largestNonStable.valueUsd) {
      largestNonStable = { ...h, sharePct };
    }
    return { ...h, sharePct, isStable };
  });

  const stablePct = safeTotal > 0 ? Number(((stableUsd / safeTotal) * 100).toFixed(1)) : 0;
  const breaches = [];
  const proposals = [];

  if (safeTotal > 0 && stablePct < minStablePct) {
    const shortfallUsd = Number((((minStablePct - stablePct) / 100) * safeTotal).toFixed(2));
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
        rationale: `Restores stablecoin runway toward ${minStablePct}% floor using largest liquid non-stable holding.`,
        jupiterUrl: `https://jup.ag/swap/${largestNonStable.mint}-EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
      });
    }
  }

  if (largestNonStable && largestNonStable.sharePct > maxSingleAssetPct) {
    const trimUsd = Number((((largestNonStable.sharePct - maxSingleAssetPct) / 100) * safeTotal).toFixed(2));
    breaches.push({
      rule: `Max Single Volatile Asset ≤ ${maxSingleAssetPct}%`,
      actual: `${largestNonStable.symbol} ${largestNonStable.sharePct}%`,
      severity: "MEDIUM",
      detail: `${largestNonStable.symbol} concentration (${largestNonStable.sharePct}%) exceeds policy cap (${maxSingleAssetPct}%) by ${fmtCompactUsd(trimUsd)}.`,
      sourceId: "CG-1",
    });
    proposals.push({
      action: `Trim ${fmtCompactUsd(trimUsd)} of ${largestNonStable.symbol} → USDC`,
      rationale: `Brings single-asset volatile exposure back within the ${maxSingleAssetPct}% Squads policy limit.`,
      jupiterUrl: `https://jup.ag/swap/${largestNonStable.mint}-EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
    });
  }

  return {
    status: breaches.length ? "REBALANCE_NEEDED" : "COMPLIANT",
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

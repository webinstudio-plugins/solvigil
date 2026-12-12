import { cgFetch } from "./coingecko.js";
import {
  KNOWN_TOKENS,
  fmtCompactUsd,
  evaluateTradeGuard,
  evaluateTreasuryPolicy,
} from "./agent-engine.js";

const DEFAULT_RPC = "https://api.mainnet-beta.solana.com";
const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SOL_MINT = "So11111111111111111111111111111111111111112";

const MINT_TO_SYM = Object.fromEntries(Object.values(KNOWN_TOKENS).map((t) => [t.mint, t]));

async function rpcCall(method, params) {
  const t0 = Date.now();
  const res = await fetch(process.env.SOLANA_RPC_URL || DEFAULT_RPC, {
    signal: AbortSignal.timeout(12000),
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`Solana RPC ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || "Solana RPC error");
  return { result: json.result, latencyMs: Math.max(1, Date.now() - t0), fetchedAt: new Date().toISOString() };
}

async function runDueDiligence(query, orderUsd, host, proto) {
  const trace = [];
  const rawQ = (query || "CRCLx").trim();
  const upper = rawQ.toUpperCase();
  const isMintLike = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(rawQ);
  const preset = KNOWN_TOKENS[upper] || (isMintLike ? MINT_TO_SYM[rawQ] : null);

  let mint = preset?.mint || (isMintLike ? rawQ : "");
  let poolsData = [];
  let dexMap = new Map();

  // Step 1: Resolve token & primary Solana DEX pools
  let step1Res;
  if (mint) {
    step1Res = await cgFetch(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools?include=dex,base_token,quote_token&page=1`, 45_000);
  } else {
    step1Res = await cgFetch(`/onchain/search/pools?query=${encodeURIComponent(rawQ)}&network=solana&include=dex,base_token,quote_token`, 45_000);
  }
  for (const inc of step1Res.data?.included || []) {
    if (inc.type === "dex") dexMap.set(inc.id, inc.attributes?.name || inc.id);
  }
  poolsData = (step1Res.data?.data || [])
    .map((p) => {
      const a = p.attributes || {};
      const dexId = p.relationships?.dex?.data?.id || "";
      const baseId = p.relationships?.base_token?.data?.id || "";
      const onQuoteSide = mint && p.relationships?.quote_token?.data?.id === "solana_" + mint;
      return {
        address: a.address || "",
        name: a.name || "",
        dex: dexMap.get(dexId) || dexId || "Solana DEX",
        baseMint: baseId.startsWith("solana_") ? baseId.slice(7) : "",
        reserveUsd: Number(a.reserve_in_usd || 0),
        vol24h: Number(a.volume_usd?.h24 || 0),
        priceUsd: Number((onQuoteSide ? a.quote_token_price_usd : a.base_token_price_usd) || 0),
        onQuoteSide: Boolean(onQuoteSide),
        change24h: !onQuoteSide && a.price_change_percentage?.h24 != null ? Number(a.price_change_percentage.h24) : null,
        createdAt: a.pool_created_at || null,
      };
    })
    .sort((a, b) => b.reserveUsd - a.reserveUsd);

  if (!mint) {
    const matches = poolsData.filter(p => p.name.split("/")[0].trim().toUpperCase() === upper);
    if (!matches.length) throw new InputError("No matching symbol. Try the full Solana mint address.");
    poolsData = matches.filter(p => p.baseMint === matches[0].baseMint);
  }
  const primaryPool = poolsData[0] || null;
  if (!mint && primaryPool?.baseMint) mint = primaryPool.baseMint;
  if (!mint) throw new InputError("No Solana pool matched. Try the full mint address.");

  trace.push({
    step: 1,
    sourceId: "CG-1",
    tool: "resolve_solana_liquidity_pools",
    endpoint: step1Res.endpoint,
    latencyMs: step1Res.latencyMs,
    cached: step1Res.cached,
    fetchedAt: step1Res.fetchedAt,
    status: "OK",
    summary: primaryPool
      ? `Resolved ${poolsData.length} Solana pools; deepest is ${primaryPool.name} on ${primaryPool.dex} (${fmtCompactUsd(primaryPool.reserveUsd)} TVL).`
      : "No active DEX pools returned.",
  });

  // Steps 2–5 in parallel: Token Security, Top Holders, Recent Trades, Reference Spot Price
  const [infoRes, holdersRes, tradesRes, spotRes] = await Promise.all([
    cgFetch(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`, 120_000).catch(() => null),
    cgFetch(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/top_holders`, 120_000).catch(() => null),
    primaryPool?.address
      ? cgFetch(`/onchain/networks/solana/pools/${encodeURIComponent(primaryPool.address)}/trades?trade_volume_in_usd_greater_than=250`, 45_000).catch(() => null)
      : Promise.resolve(null),
    cgFetch(`/onchain/simple/networks/solana/token_price/${encodeURIComponent(mint)}?include_24hr_price_change=true`, 30_000).catch(() => null),
  ]);

  const infoAttrs = infoRes?.data?.data?.attributes || {};
  const symbol = (preset?.symbol || infoAttrs.symbol || primaryPool?.name?.split("/")?.[0]?.trim() || mint.slice(0, 6)).toUpperCase();
  const tokenName = preset?.name || infoAttrs.name || symbol;
  const gtScore = infoAttrs.gt_score !== undefined && infoAttrs.gt_score !== null ? Number(Number(infoAttrs.gt_score).toFixed(1)) : null;
  const gtDetails = infoAttrs.gt_score_details || {};

  if (infoRes) {
    trace.push({
      step: 2,
      sourceId: "CG-2",
      tool: "fetch_token_security_profile",
      endpoint: infoRes.endpoint,
      latencyMs: infoRes.latencyMs,
      cached: infoRes.cached,
      fetchedAt: infoRes.fetchedAt,
      status: "OK",
      summary: `Token ${symbol} (${tokenName}) · CoinGecko GT Security Score ${gtScore !== null ? `${gtScore}/100` : "N/A"}.`,
    });
  }

  const rawHolders = holdersRes?.data?.data?.attributes?.holders || [];
  const topHolders = rawHolders.slice(0, 10).map((h) => ({
    rank: h.rank,
    address: h.address,
    label: h.label || null,
    percentage: Number(Number(h.percentage || 0).toFixed(2)),
  }));
  const top10Pct = topHolders.length ? Number(topHolders.reduce((s, h) => s + h.percentage, 0).toFixed(2)) : null;

  if (holdersRes) {
    trace.push({
      step: 3,
      sourceId: "CG-3",
      tool: "audit_top_holder_concentration",
      endpoint: holdersRes.endpoint,
      latencyMs: holdersRes.latencyMs,
      cached: holdersRes.cached,
      fetchedAt: holdersRes.fetchedAt,
      status: "OK",
      summary: top10Pct !== null ? `Top 10 wallets hold ${top10Pct}% of ${symbol} supply.` : "Holder distribution unavailable.",
    });
  }

  const rawTrades = tradesRes?.data?.data || [];
  let buyVol = 0;
  let sellVol = 0;
  let whaleTradesCount = 0;
  function direction(a) {
    const kind = (a.kind || "").toLowerCase();
    if (!primaryPool?.onQuoteSide) return kind;
    return kind === "buy" ? "sell" : kind === "sell" ? "buy" : kind;
  }
  const recentTrades = rawTrades.slice(0, 12).map((t) => {
    const a = t.attributes || {};
    const vol = Number(a.volume_in_usd || 0);
    const kind = direction(a);
    return {
      kind,
      volumeUsd: Number(vol.toFixed(2)),
      timestamp: a.block_timestamp || null,
      txHash: a.tx_hash || "",
    };
  });
  for (const t of rawTrades) {
    const a = t.attributes || {};
    const vol = Number(a.volume_in_usd || 0);
    if (direction(a) === "buy") buyVol += vol;
    if (direction(a) === "sell") sellVol += vol;
    if (vol >= 10_000) whaleTradesCount++;
  }
  const totalTradeVol = buyVol + sellVol;
  const recentBuySharePct = totalTradeVol > 0 ? Number(((buyVol / totalTradeVol) * 100).toFixed(1)) : null;

  if (tradesRes) {
    trace.push({
      step: 4,
      sourceId: "CG-4",
      tool: "inspect_onchain_swap_flow",
      endpoint: tradesRes.endpoint,
      latencyMs: tradesRes.latencyMs,
      cached: tradesRes.cached,
      fetchedAt: tradesRes.fetchedAt,
      status: "OK",
      summary: `Scanned ${rawTrades.length} live swaps (≥$250): ${recentBuySharePct === null ? "no classified volume" : recentBuySharePct + "% buy volume"}, ${whaleTradesCount} whale swaps (≥$10K).`,
    });
  }

  const refPriceUsd = Number(spotRes?.data?.data?.attributes?.token_prices?.[mint] || 0);
  const change24hRaw = spotRes?.data?.data?.attributes?.h24_price_change_percentage?.[mint];
  const change24h = change24hRaw !== undefined && change24hRaw !== null ? Number(Number(change24hRaw).toFixed(2)) : primaryPool?.change24h ?? null;

  if (spotRes && refPriceUsd > 0) {
    trace.push({
      step: 5,
      sourceId: "CG-5",
      tool: "verify_reference_spot_price",
      endpoint: spotRes.endpoint,
      latencyMs: spotRes.latencyMs,
      cached: spotRes.cached,
      fetchedAt: spotRes.fetchedAt,
      status: "OK",
      summary: `CoinGecko reference spot for ${symbol}: $${refPriceUsd < 0.01 ? refPriceUsd.toFixed(7) : refPriceUsd.toFixed(4)} (${change24h == null ? "change unavailable" : (change24h >= 0 ? "+" : "") + change24h + "% 24h"}).`,
    });
  }

  const poolAgeDays = primaryPool?.createdAt
    ? Number(((Date.now() - Date.parse(primaryPool.createdAt)) / 86_400_000).toFixed(1))
    : null;

  const guard = evaluateTradeGuard({
    symbol,
    orderUsd,
    bestPoolReserveUsd: primaryPool?.reserveUsd || 0,
    bestPoolVol24h: primaryPool?.vol24h || 0,
    poolPriceUsd: primaryPool?.priceUsd || 0,
    refPriceUsd,
    gtScore,
    top10HolderPct: top10Pct,
    recentBuySharePct,
    poolAgeDays,
  });

  return {
    ok: true,
    mode: "dd",
    generatedAt: new Date().toISOString(),
    token: {
      mint,
      symbol,
      name: tokenName,
      image: infoAttrs.image_url || null,
      priceUsd: refPriceUsd > 0 ? refPriceUsd : primaryPool?.priceUsd || null,
      change24h,
      gtScore,
      gtDetails,
      top10Pct,
    },
    orderUsd,
    primaryPool,
    pools: poolsData.slice(0, 5),
    topHolders,
    tradeFlow: {
      scannedCount: rawTrades.length,
      buyVolUsd: Number(buyVol.toFixed(2)),
      sellVolUsd: Number(sellVol.toFixed(2)),
      buySharePct: recentBuySharePct,
      whaleTradesCount,
      recentTrades,
    },
    guard,
    links: {
      jupiter: guard.decision === "BLOCK" || mint === KNOWN_TOKENS.USDC.mint ? null : `https://jup.ag/swap/USDC-${mint}`,
      solscan: `https://solscan.io/token/${mint}`,
      blinkUrl: `${proto}://${host}/api/actions/guard?query=${encodeURIComponent(mint)}&orderUsd=${orderUsd}`,
    },
    trace,
  };
}

async function runWhyMoved(host, proto) {
  const trace = [];
  const [trendRes, ecoRes, catsRes] = await Promise.all([
    cgFetch("/onchain/networks/solana/trending_pools?include=dex,base_token&duration=24h", 60_000),
    cgFetch("/coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc&per_page=25&page=1&price_change_percentage=24h,7d", 90_000),
    cgFetch("/coins/categories?order=market_cap_desc", 180_000),
  ]);

  trace.push({
    step: 1,
    sourceId: "CG-1",
    tool: "scan_trending_solana_pools",
    endpoint: trendRes.endpoint,
    latencyMs: trendRes.latencyMs,
    cached: trendRes.cached,
    fetchedAt: trendRes.fetchedAt,
    status: "OK",
    summary: `Scanned ${(trendRes.data?.data || []).length} trending Solana pools for 24h order-flow surges.`,
  });
  trace.push({
    step: 2,
    sourceId: "CG-2",
    tool: "fetch_solana_ecosystem_movers",
    endpoint: ecoRes.endpoint,
    latencyMs: ecoRes.latencyMs,
    cached: ecoRes.cached,
    fetchedAt: ecoRes.fetchedAt,
    status: "OK",
    summary: `Ranked ${(ecoRes.data || []).length} Solana ecosystem assets by 24h volume.`,
  });
  trace.push({
    step: 3,
    sourceId: "CG-3",
    tool: "correlate_sector_tailwinds",
    endpoint: catsRes.endpoint,
    latencyMs: catsRes.latencyMs,
    cached: catsRes.cached,
    fetchedAt: catsRes.fetchedAt,
    status: "OK",
    summary: "Loaded sector market-cap changes as comparison points for the scan.",
  });

  const dexMap = new Map();
  for (const inc of trendRes.data?.included || []) {
    if (inc.type === "dex") dexMap.set(inc.id, inc.attributes?.name || inc.id);
  }

  const sectorMap = new Map((catsRes.data || []).map((c) => [c.id, c]));
  const solMeme = sectorMap.get("solana-meme-coins");
  const rwa = sectorMap.get("real-world-assets-rwa");
  const ai = sectorMap.get("ai-agents");

  const movers = (trendRes.data?.data || []).slice(0, 8).map((p) => {
    const a = p.attributes || {};
    const dexId = p.relationships?.dex?.data?.id || "";
    const baseId = p.relationships?.base_token?.data?.id || "";
    const mint = baseId.startsWith("solana_") ? baseId.slice(7) : "";
    const vol24h = Number(a.volume_usd?.h24 || 0);
    const tvl = Number(a.reserve_in_usd || 0);
    const chg24h = Number(a.price_change_percentage?.h24 || 0);
    const buys = Number(a.transactions?.h24?.buys || 0);
    const sells = Number(a.transactions?.h24?.sells || 0);
    const buyPct = buys + sells > 0 ? Number(((buys / (buys + sells)) * 100).toFixed(1)) : null;
    const turnover = tvl > 0 ? Number((vol24h / tvl).toFixed(2)) : 0;

    const drivers = [];
    if (turnover >= 2) drivers.push(`Elevated DEX turnover (${turnover}× Vol/TVL on ${dexMap.get(dexId) || dexId})`);
    if (buyPct === null) drivers.push("No swap counts in this sample.");
    else if (buyPct >= 56) drivers.push(`Buyer-dominated onchain order flow (${buyPct}% buys across ${(buys + sells).toLocaleString()} swaps)`);
    else if (buyPct <= 44) drivers.push(`Sell-pressure imbalance (${(100 - buyPct).toFixed(1)}% sells across ${(buys + sells).toLocaleString()} swaps)`);
    else drivers.push(`Two-way trading (${(buys + sells).toLocaleString()} 24h swaps)`);

    // Category movements are a benchmark, not a classification or a causal explanation.
    const benchmarks = [["Solana memes", solMeme], ["RWA", rwa], ["AI agents", ai]]
      .filter(([, c]) => Number.isFinite(c?.market_cap_change_24h))
      .map(([label, c]) => label + " " + c.market_cap_change_24h.toFixed(2) + "%");
    if (benchmarks.length) drivers.push("Sector context (24h change) · " + benchmarks.join(", "));

    return {
      name: a.name || "Unknown",
      mint,
      poolAddress: a.address || "",
      dex: dexMap.get(dexId) || dexId || "Solana DEX",
      priceUsd: Number(a.base_token_price_usd || 0),
      change24h: Number(chg24h.toFixed(2)),
      vol24h: Number(vol24h.toFixed(2)),
      reserveUsd: Number(tvl.toFixed(2)),
      turnover,
      buyPct,
      tx24h: buys + sells,
      drivers,
      citations: ["CG-1", "CG-3"],
    };
  });

  const ecosystemBenchmarks = (ecoRes.data || [])
    .filter((c) => !["usdt", "usdc", "pyusd"].includes((c.symbol || "").toLowerCase()))
    .slice(0, 6)
    .map((c) => ({
      symbol: (c.symbol || "").toUpperCase(),
      name: c.name,
      priceUsd: c.current_price,
      change24h: Number((c.price_change_percentage_24h || 0).toFixed(2)),
      vol24h: c.total_volume,
      mcapUsd: c.market_cap,
    }));

  return {
    ok: true,
    mode: "movers",
    generatedAt: new Date().toISOString(),
    movers,
    ecosystemBenchmarks,
    links: {
      blinkUrl: `${proto}://${host}/api/actions/guard?query=SOL&orderUsd=10000`,
    },
    trace,
  };
}

async function runTreasuryWatchdog(address, minStablePct, maxSingleAssetPct, host, proto) {
  const trace = [];
  const addr = (address || "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) {
    throw new Error("Please provide a valid Solana treasury/wallet address.");
  }

  const [balRpc, tokRpc] = await Promise.all([
    rpcCall("getBalance", [addr, { commitment: "confirmed" }]),
    rpcCall("getTokenAccountsByOwner", [addr, { programId: TOKEN_PROGRAM_ID }, { encoding: "jsonParsed" }]),
  ]);

  const solAmt = (balRpc.result?.value || 0) / 1e9;
  const rawHoldings = [{ mint: SOL_MINT, symbol: "SOL", name: "Solana", amount: solAmt }];
  for (const acc of tokRpc.result?.value || []) {
    const info = acc?.account?.data?.parsed?.info;
    const amt = Number(info?.tokenAmount?.uiAmount || 0);
    if (amt > 0 && info?.mint) {
      const k = MINT_TO_SYM[info.mint];
      const prior = rawHoldings.find(h => h.mint === info.mint);
      if (prior) {
        prior.amount += amt;
        continue;
      }
      rawHoldings.push({
        mint: info.mint,
        symbol: k?.symbol || `${info.mint.slice(0, 4)}…${info.mint.slice(-4)}`,
        name: k?.name || "SPL Token",
        amount: amt,
      });
    }
  }

  trace.push({
    step: 1,
    sourceId: "RPC-1",
    tool: "query_solana_treasury_balances",
    endpoint: "Solana Mainnet RPC (getBalance + getTokenAccountsByOwner)",
    latencyMs: Math.max(balRpc.latencyMs, tokRpc.latencyMs),
    cached: false,
    fetchedAt: balRpc.fetchedAt,
    status: "OK",
    summary: `Loaded ${rawHoldings.length} onchain token balances from Solana Mainnet for ${addr.slice(0, 6)}…${addr.slice(-4)}.`,
  });

  const mints = rawHoldings.map(h => h.mint).sort((a,b) => Number(!!MINT_TO_SYM[b]) - Number(!!MINT_TO_SYM[a])).slice(0,20);
  const priceRes = await cgFetch(
    `/onchain/simple/networks/solana/token_price/${mints.join(",")}?include_24hr_price_change=true`,
    30_000
  );
  const pMap = priceRes.data?.data?.attributes?.token_prices || {};
  let totalUsd = 0;
  const valued = rawHoldings
    .map((h) => {
      const priceUsd = Number(pMap[h.mint] || 0);
      const valueUsd = h.amount * priceUsd;
      totalUsd += valueUsd;
      return { ...h, priceUsd: priceUsd || null, valueUsd: priceUsd ? valueUsd : null };
    })
    .sort((a, b) => b.valueUsd - a.valueUsd);

  trace.push({
    step: 2,
    sourceId: "CG-1",
    tool: "mark_treasury_to_coingecko_market",
    endpoint: priceRes.endpoint,
    latencyMs: priceRes.latencyMs,
    cached: priceRes.cached,
    fetchedAt: priceRes.fetchedAt,
    status: "OK",
    summary: `Marked ${valued.filter(h => h.priceUsd).length} of ${valued.length} holdings to live CoinGecko Pro prices: total valued treasury ${fmtCompactUsd(totalUsd)}.`,
  });

  const policyStart = performance.now();
  const policy = evaluateTreasuryPolicy({
    holdings: valued,
    totalValueUsd: totalUsd,
    minStablePct,
    maxSingleAssetPct,
  });

  trace.push({
    step: 3,
    sourceId: "POLICY-1",
    tool: "evaluate_treasury_policy_rules",
    endpoint: "Deterministic Policy Engine (SolVigil Guard)",
    latencyMs: performance.now() - policyStart,
    cached: false,
    fetchedAt: new Date().toISOString(),
    status: policy.status === "COMPLIANT" ? "OK" : "ALERT",
    summary:
      policy.status === "COMPLIANT"
        ? `Treasury passes policy (${policy.stablePct}% stables ≥ ${minStablePct}% floor).`
        : policy.status === "INCOMPLETE" ? "Insufficient price coverage for a complete policy check."
        : `${policy.breaches.length} policy breach(es) detected — generated ${policy.proposals.length} rebalance action(s).`,
  });

  return {
    ok: true,
    mode: "treasury",
    generatedAt: new Date().toISOString(),
    address: addr,
    totalValueUsd: totalUsd,
    policy,
    links: {
      solscan: `https://solscan.io/account/${addr}`,
      blinkUrl: `${proto}://${host}/api/actions/guard?query=SOL&orderUsd=10000`,
    },
    trace,
  };
}

export class InputError extends Error {}

export function appOrigin(req) {
  const host = req.headers?.host || "";
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
    ? "http://" + host : "https://solvigil-six.vercel.app";
}

export async function runMission(mode, args, req) {
  const origin = new URL(appOrigin(req));
  const host = origin.host;
  const proto = origin.protocol.slice(0, -1);
  if (mode === "movers") return runWhyMoved(host, proto);
  if (mode === "treasury") {
    const address = (args.address ?? "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg").trim();
    const min = Number(args.minStablePct ?? 30);
    const max = Number(args.maxSingleAssetPct ?? 50);
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) ||
        ![min, max].every(n => Number.isFinite(n) && n >= 0 && n <= 100)) {
      throw new InputError("Check the address and enter limits from 0 to 100.");
    }
    return runTreasuryWatchdog(address, min, max, host, proto);
  }
  if (mode === "dd") {
    const q = (args.query ?? "CRCLx").trim();
    const usd = Number(args.orderUsd ?? 10000);
    if (!q || q.length > 128 || !Number.isFinite(usd) || usd < 100) {
      throw new InputError("Enter a symbol or mint and an order size of at least $100.");
    }
    return runDueDiligence(q, usd, host, proto);
  }
  throw new InputError("Choose dd, movers or treasury.");
}

export function errorText(error) {
  return error instanceof InputError ? error.message : "Live sources could not complete this run. Please retry.";
}

export function sendFailure(res, error) {
  res.statusCode = error instanceof InputError ? 400 : 503;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ ok: false, error: errorText(error) }));
}

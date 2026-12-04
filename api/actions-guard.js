import { cgFetch } from "../lib/coingecko.js";
import { KNOWN_TOKENS, evaluateTradeGuard, fmtCompactUsd } from "../lib/agent-engine.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Content-Encoding, Accept-Encoding");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const url = new URL(req.url, "http://localhost");
    const q = (url.searchParams.get("query") || "CRCLx").trim();
    const orderUsd = Math.max(100, Number(url.searchParams.get("orderUsd") || 10000));
    const preset = KNOWN_TOKENS[q.toUpperCase()];
    const mint = preset?.mint || (/^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(q) ? q : KNOWN_TOKENS.CRCLX.mint);

    const [poolsRes, infoRes, spotRes] = await Promise.all([
      cgFetch(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`, 45_000),
      cgFetch(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`, 120_000).catch(() => null),
      cgFetch(`/onchain/simple/networks/solana/token_price/${encodeURIComponent(mint)}`, 30_000).catch(() => null),
    ]);

    const best = (poolsRes.data?.data || [])
      .map((p) => p.attributes || {})
      .sort((a, b) => Number(b.reserve_in_usd || 0) - Number(a.reserve_in_usd || 0))[0] || {};
    const infoAttrs = infoRes?.data?.data?.attributes || {};
    const symbol = (preset?.symbol || infoAttrs.symbol || mint.slice(0, 6)).toUpperCase();
    const gtScore = infoAttrs.gt_score != null ? Number(Number(infoAttrs.gt_score).toFixed(1)) : null;
    const refPrice = Number(spotRes?.data?.data?.attributes?.token_prices?.[mint] || best.base_token_price_usd || 0);

    const guard = evaluateTradeGuard({
      symbol,
      orderUsd,
      bestPoolReserveUsd: Number(best.reserve_in_usd || 0),
      bestPoolVol24h: Number(best.volume_usd?.h24 || 0),
      poolPriceUsd: Number(best.base_token_price_usd || refPrice),
      refPriceUsd: refPrice,
      gtScore,
      top10HolderPct: null,
      recentBuySharePct: null,
      poolAgeDays: null,
    });

    const host = req.headers?.host || "solvigil.vercel.app";
    const proto = host.startsWith("127.0.0.1") || host.startsWith("localhost") ? "http" : "https";

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        type: "action",
        icon: infoAttrs.image_url || "https://assets.coingecko.com/coins/images/4128/large/solana.png",
        title: `SolVigil Agent Guard · ${symbol} (${guard.decision})`,
        description: `Autonomous check for ${fmtCompactUsd(orderUsd)} swap: Pool TVL ${fmtCompactUsd(best.reserve_in_usd || 0)}, Est. Impact ${guard.impactPct.toFixed(2)}%, GT Score ${gtScore ?? "N/A"}/100, Spread vs Spot ${guard.priceGapPct}%. Powered by CoinGecko Pro API.`,
        label: `Inspect ${symbol} Trace`,
        links: {
          actions: [
            { label: `Open Full DD Trace`, href: `${proto}://${host}/?mode=dd&query=${encodeURIComponent(mint)}&orderUsd=${orderUsd}` },
            { label: `Execute on Jupiter`, href: `https://jup.ag/swap/USDC-${mint}` },
          ],
        },
      })
    );
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ message: err.message }));
  }
}

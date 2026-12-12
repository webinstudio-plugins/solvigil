import { runMission, appOrigin, sendFailure } from "../lib/agent-missions.js";
import { actionHeaders } from "../lib/action-headers.js";
import { fmtCompactUsd } from "../lib/agent-engine.js";

export default async function handler(req, res) {
  actionHeaders(res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }

  try {
    const params = new URL(req.url, appOrigin(req)).searchParams;
    const { token, orderUsd, guard, primaryPool } = await runMission("dd", Object.fromEntries(params), req);
    const query = new URLSearchParams({ query: token.mint, orderUsd });
    if (req.method === "POST") {
      return res.end(JSON.stringify({
        type: "external-link",
        externalLink: appOrigin(req) + "/?mode=dd&" + query,
      }));
    }

    const label = "Review the full trace";
    const image = /^https:\/\/(?:coin-images|assets)\.coingecko\.com\//.test(token.image)
      ? token.image : appOrigin(req) + "/mark.svg";
    res.end(JSON.stringify({
      type: "action",
      icon: image,
      title: `SolVigil · ${token.symbol} · ${guard.decision}`,
      description: `${fmtCompactUsd(orderUsd)} scenario · ${fmtCompactUsd(primaryPool?.reserveUsd)} pool · ${guard.impactPct}% estimated impact · GT score ${token.gtScore ?? "unavailable"}. Review the evidence before acting. Powered by CoinGecko API.`,
      label,
      links: { actions: [
        { type: "external-link", label, href: appOrigin(req) + "/api/actions/guard?" + query },
      ] },
    }));
  } catch (error) {
    sendFailure(res, error);
  }
}

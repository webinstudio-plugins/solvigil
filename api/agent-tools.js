import { tools } from "../lib/tools.js";

const queries = {
  dd: "&query={symbolOrMint}&orderUsd={amount}",
  movers: "",
  treasury: "&address={solanaAddress}&minStablePct=30&maxSingleAssetPct=50",
};

export default function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  res.end(JSON.stringify({
    name: "solvigil-solana-agent-tools",
    version: "2.0.0",
    mcp: { transport: "Streamable HTTP", endpoint: "/api/mcp" },
    tools: Object.entries(tools).map(([mode, t]) => ({
      name: t.name, method: "GET", endpoint: "/api/agent/run?mode=" + mode + queries[mode],
      returns: t.description, inputSchema: t.inputSchema,
    })),
  }));
}

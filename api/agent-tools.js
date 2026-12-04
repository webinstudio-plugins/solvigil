export default function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(
    JSON.stringify({
      name: "solvigil-solana-agent-tools",
      version: "1.0.0",
      description: "Grounded CoinGecko Pro + Solana Mainnet RPC tool endpoints for autonomous AI agents (Claude Code, Codex, Solana Agent Kit).",
      tools: [
        {
          name: "solana_token_due_diligence_and_trade_guard",
          method: "GET",
          endpoint: "/api/agent/run?mode=dd&query={symbolOrMint}&orderUsd={amount}",
          returns: "Deterministic APPROVE/CAUTION/BLOCK execution verdict + cited research memo + step-by-step CoinGecko Pro tool trace.",
        },
        {
          name: "solana_why_did_it_move_scout",
          method: "GET",
          endpoint: "/api/agent/run?mode=movers",
          returns: "Live Solana trending movers correlated with DEX turnover, onchain buy/sell order flow, and sector rotations.",
        },
        {
          name: "solana_treasury_policy_watchdog",
          method: "GET",
          endpoint: "/api/agent/run?mode=treasury&address={solanaAddress}&minStablePct=30&maxSingleAssetPct=50",
          returns: "Live Solana Mainnet RPC balances priced via CoinGecko Pro against enforceable Squads treasury policy rules + Jupiter rebalance proposals.",
        },
      ],
    })
  );
}

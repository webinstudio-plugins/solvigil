# SolVigil

[Open the workbench](https://solvigil-six.vercel.app) · [Try a large CRCLx order](https://solvigil-six.vercel.app/?mode=dd&query=CRCLx&orderUsd=250000) · [MCP endpoint](https://solvigil-six.vercel.app/api/mcp) · [Powered by CoinGecko API](https://www.coingecko.com/en/api)

A Solana agent can find a popular pool in seconds. Can it show why a particular order passed its checks? SolVigil runs three read-only research tools, attaches the source and time to each step, and makes the same evidence available to a person or an MCP client.

![SolVigil trade guard and source ledger](docs/01_dd_trade_guard.png)

## Try the three missions

1. **Trade Guard** — Keep CRCLx selected, change the order size and run the agent. Select a citation to find the pool, price, GT Score, holders or trade sample behind a rule. Copy the cited memo. A blocked result withholds the Jupiter link.
2. **Why Did It Move?** — Compare trending pools by turnover and the buy/sell split of swap counts. Open any base mint in Trade Guard. Category performance is context and cannot establish why an asset moved.
3. **Treasury Watchdog** — Enter a public Solana address or use the sample. Adjust the stablecoin floor and maximum single volatile holding. The report identifies unpriced balances. Each proposed change is a separate hypothetical scenario.

| Pool research | Treasury policy |
| --- | --- |
| ![Solana movers](docs/02_why_it_moved_scout.png) | ![Treasury balance audit](docs/03_treasury_watchdog.png) |

[View the mobile workbench](docs/04_mobile_workbench.png)

## Data flow

The browser in `public/`, the [REST catalog](https://solvigil-six.vercel.app/api/agent/tools), the [Solana Action](https://solvigil-six.vercel.app/api/actions/guard?query=CRCLx&orderUsd=250000) and the MCP handler reuse `lib/agent-missions.js`. No language model or wallet signature is required. The tool outputs are deterministic for the same inputs and source data.

| Mission | Server requests | How the result is used |
| --- | --- | --- |
| Trade Guard | CoinGecko Pro onchain token pools or pool search, token info, top holders, pool trades over $250 and simple token prices | Choose the deepest returned pool and compare its token side with the mint price. Compute holder concentration and the buy share of sampled USD volume. |
| Market Scout | Solana trending pools, `/coins/markets` for the Solana ecosystem and `/coins/categories` | Put volume and trade counts beside broader market benchmarks. |
| Treasury | Solana Mainnet RPC `getBalance` and `getTokenAccountsByOwner`, then CoinGecko Pro multi-mint token prices | Combine accounts by mint and test the priced portion of native SOL and standard SPL Token balances. The price request covers up to 20 mints. |

Only the server reads `COINGECKO_PRO_API_KEY`. The bounded, in-memory cache in `lib/coingecko.js` retains responses for 30–180 seconds by resource. Cached results keep their original retrieval timestamp. A trace contains the endpoint path, elapsed time, retrieval time and a short summary. No upstream credentials are returned to clients.

### Interpreting the guard

| Rule | Warning | Block |
| --- | --- | --- |
| Pool reserve or model impact | Below $150K or at least 1.5% | Below $25K or at least 5% |
| Pool vs. spot gap | At least 1.2% | At least 4% |
| GT Score | Below 65 | Below 45 |
| Top holder share | At least 60% | — |
| Buy share of recent volume | Below 35% | — |

The model uses `order / (reserve / 2 + order)` for single-pool impact. The 1% size is `floor(reserve / 198)`. Concentrated liquidity, fees and routing can produce different fills. A missing signal raises a warning and missing liquidity blocks the scenario. Any block takes priority, any warning produces CAUTION, and five passes produce APPROVE. These labels describe configured rules. They are neither investment advice nor executable quotes.

Stablecoins are identified by mint. The policy shows incomplete coverage when unpriced balances prevent a full pass. Its thresholds are local to the report. SolVigil cannot enforce a multisig policy, sign a transfer or submit a swap.

## Use an agent client

Set a Streamable HTTP server URL of `https://solvigil-six.vercel.app/api/mcp`. The stateless adapter implements initialization, notifications, ping, tool discovery and tool calls. Its three read-only tools expose JSON Schema inputs and return both text and structured JSON. Example tool call after initialization:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "solana_token_due_diligence_and_trade_guard",
    "arguments": { "query": "CRCLx", "orderUsd": 250000 }
  }
}
```

For plain HTTP, use [the same trade check](https://solvigil-six.vercel.app/api/agent/run?mode=dd&query=CRCLx&orderUsd=250000), [market scan](https://solvigil-six.vercel.app/api/agent/run?mode=movers) or [sample policy audit](https://solvigil-six.vercel.app/api/agent/run?mode=treasury). Prefer an exact mint to an ambiguous ticker. Treat external token names and metadata as untrusted data.

The [Actions manifest](https://solvigil-six.vercel.app/actions.json) maps to the guard. GET returns a preview. POST returns a typed external link to the full report for the resolved mint and size. The action never creates a transaction.

## Run locally

Node.js 20 or newer is sufficient. There are no runtime dependencies.

```sh
git clone https://github.com/webinstudio-plugins/solvigil.git
cd solvigil
npm test
npm run dev
```

Tests run offline against controlled fixtures. Live requests require a CoinGecko Pro key with onchain access. Set the server environment before starting the dev server, using [the example](.env.example) as a guide. The server also accepts an ignored `.env.local` for your own development credentials. Optionally configure `SOLANA_RPC_URL`. Open [localhost on port 3114](http://127.0.0.1:3114).

For Vercel, set secrets in the project environment. Keep credentials out of public files, client environment prefixes, query strings and Git. The local dev server and Vercel rewrites expose the same routes.

# SolVigil

**Autonomous Grounded Solana Due-Diligence, "Why Did It Move?" Market Scout & Pre-Trade Execution Guard Agent.**

Built from scratch during **Long Tail: A CoinGecko API × Superteam Solana Hackathon** (*AI Agents* track, Dec 2026).

- **Live Production Workbench:** https://solvigil-six.vercel.app
- **Machine-Readable Agent / MCP Tool Schema:** https://solvigil-six.vercel.app/api/agent/tools
- **Solana Blink Manifest (`/actions.json`):** https://solvigil-six.vercel.app/actions.json
- **Live Trade Guard Blink API:** https://solvigil-six.vercel.app/api/actions/guard?query=CRCLx&orderUsd=10000

---

## Why SolVigil?

AI trading and research agents fail when they hallucinate prices, ignore shallow DEX liquidity, or output unverified opinions without showing their work.

**SolVigil** executes a **deterministic, verifiable multi-step tool pipeline** against live CoinGecko Pro API and Solana Mainnet RPC where **every metric, guardrail check, and memo claim carries an interactive source citation (`[CG-1]`..`[CG-5]`, `[RPC-1]`, `[POLICY-1]`)** linked directly to the live Grounding Ledger:

1. **Mission 1 — Token Due-Diligence & Pre-Trade Execution Guard:** Runs 5 live tool steps (`resolve_solana_liquidity_pools` → `fetch_token_security_profile` → `audit_top_holder_concentration` → `inspect_onchain_swap_flow` → `verify_reference_spot_price`) and enforces 5 guardrails (Execution Liquidity, Pool vs. CoinGecko Spot Gap, GT Security Score, Top-10 Whale Concentration, Live Swap Pressure) to issue an auditable **`APPROVE` / `CAUTION` / `BLOCK`** verdict + copyable cited research memo.
2. **Mission 2 — "Why Did It Move?" Autonomous Market Scout:** Correlates trending Solana movers with live DEX turnover (`Vol/TVL`), 24h onchain buy/sell swap imbalance, and CoinGecko sector rotations — with 1-click **`Run DD Guard →`** drilldown into any mover's mint.
3. **Mission 3 — Treasury Policy Watchdog (Squads / DAO Guard):** Reads live Solana Mainnet RPC balances (`getBalance` + `getTokenAccountsByOwner`), marks holdings to CoinGecko Pro prices, audits stablecoin runway and single-asset caps, and drafts executable Jupiter rebalance proposals when policy breaches occur.
4. **Agent-to-Agent API & Solana Blinks:** Exposes `/api/agent/tools` and `/api/agent/run?mode=dd|movers|treasury` so external AI agents (Claude Code, Codex, Solana Agent Kit) can call SolVigil as a grounded Solana pre-trade check, plus live Solana Actions / Blinks at `/api/actions/guard`.

---

## Screenshots (Live Production)

### 1. Token DD & Pre-Trade Execution Guard with Clickable Grounding Ledger (`[CG-1]`..`[CG-5]`)
![Token DD and Trade Guard](docs/01_dd_trade_guard.png)

### 2. "Why Did It Move?" Autonomous Market Scout & Sector Correlation
![Why Did It Move Scout](docs/02_why_it_moved_scout.png)

### 3. Live Solana Mainnet RPC Treasury Policy Watchdog
![Treasury Policy Watchdog](docs/03_treasury_watchdog.png)

### 4. Mobile Workbench (`390px` Viewport — Zero Overflow)
![Mobile Workbench](docs/04_mobile_workbench.png)

---

## How CoinGecko API is used

All CoinGecko Pro API calls run strictly **server-side** (`api/*.js` and `lib/coingecko.js`) using `COINGECKO_PRO_API_KEY` from environment variables (never committed to git and never exposed to browser clients). Every call records real latency (`ms`), cache state, endpoint path, and UTC timestamp in the live **Execution Trace**.

| Agent Tool Step | CoinGecko Pro API Endpoint |
| :--- | :--- |
| `resolve_solana_liquidity_pools` | `GET /onchain/networks/solana/tokens/{mint}/pools?include=dex,base_token,quote_token` & `/onchain/search/pools` |
| `fetch_token_security_profile` | `GET /onchain/networks/solana/tokens/{mint}/info` |
| `audit_top_holder_concentration` | `GET /onchain/networks/solana/tokens/{mint}/top_holders` |
| `inspect_onchain_swap_flow` | `GET /onchain/networks/solana/pools/{pool}/trades?trade_volume_in_usd_greater_than=250` |
| `verify_reference_spot_price` | `GET /onchain/simple/networks/solana/token_price/{mint}?include_24hr_price_change=true` |
| `scan_trending_solana_pools` | `GET /onchain/networks/solana/trending_pools?include=dex,base_token&duration=24h` |
| `fetch_solana_ecosystem_movers` | `GET /coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc` |
| `correlate_sector_tailwinds` | `GET /coins/categories?order=market_cap_desc` |

---

## How Solana is used

1. **Solana Onchain Microstructure & Trade Surveillance:** Audits live Raydium CLMM, Orca, PumpSwap, and Meteora pool reserves, up to 300 live onchain swaps per pool, and top-10 SPL token holders before approving trade execution.
2. **Solana Mainnet RPC Treasury Watchdog & Wallet Connect:** Connects to Phantom / Solflare browser extensions (`window.solana`) or inspects any Solana treasury address via live RPC (`getBalance` + `getTokenAccountsByOwner`), drafting Jupiter rebalance swaps on policy breaches.
3. **Solana Actions / Blinks (`/actions.json` + `/api/actions/guard`):** Serves CORS-compliant Solana Action cards showing live `APPROVE` / `CAUTION` / `BLOCK` pre-trade verdicts with 1-click Jupiter and full trace deep links.

---

## Run Locally in 15 Seconds (Zero External Dependencies)

Requires **Node.js 20+** and a CoinGecko Pro / Analyst API key (no `npm install` needed).

```bash
git clone https://github.com/webinstudio-plugins/solvigil.git
cd solvigil

# 1. Copy example env and add your CoinGecko Pro API key
cp .env.example .env.local
# Edit .env.local -> set COINGECKO_PRO_API_KEY=your_key

# 2. Run deterministic guardrail & treasury policy unit tests
npm test

# 3. Start the server
npm start
# Open http://127.0.0.1:3114
```

---

## Attribution & Disclaimer

SolVigil provides deterministic onchain risk analysis and policy verification grounded in live data. It does not execute custody transactions automatically and is not financial advice.

Market & onchain data powered by [CoinGecko API](https://www.coingecko.com/en/api).

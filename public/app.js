const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const defaultAddress = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";
const presets = ["CRCLx", "NVDAx", "SOL", "JUP", "BONK", "WIF", "PYTH"];
const missions = {
  dd: {
    title: "Token DD & Trade Guard", description: "Evaluate a token and proposed trade against five deterministic guardrails.", icon: "guard", action: "Run Agent",
    diagram: ["Market data", "Swap activity", "Trade verdict", "Trade screening"],
    steps: ["Resolve liquidity pools", "Fetch security profile", "Audit top holders", "Inspect swap flow", "Verify reference price"],
    sources: ["CG-1", "CG-2", "CG-3", "CG-4", "CG-5"]
  },
  movers: {
    title: "Why Did It Move?", description: "Trace trending Solana pools to turnover, order flow, and sector performance.", icon: "scan", action: "Run Autonomous Market Scan",
    diagram: ["Trending pools", "Sector data", "Mover drivers", "Market scout"],
    steps: ["Scan trending Solana pools", "Fetch ecosystem benchmarks", "Correlate sector moves"], sources: ["CG-1", "CG-2", "CG-3"]
  },
  treasury: {
    title: "Treasury Policy Watchdog", description: "Audit wallet balances against your stablecoin runway and concentration limits.", icon: "wallet", action: "Audit Treasury",
    diagram: ["RPC balances", "Token prices", "Policy audit", "Treasury policy"],
    steps: ["Read treasury balances", "Price treasury holdings", "Evaluate policy rules"], sources: ["RPC-1", "CG-1", "POLICY-1"]
  }
};
const rules = [
  ["liquidity", "Execution liquidity", "Estimate order impact against the deepest pool.", "layers", "CG-1"],
  ["price_gap", "Pool vs. reference spot", "Compare the pool quote with the reference price.", "scan", "CG-5"],
  ["gt_security", "Token security", "Inspect the GeckoTerminal security score.", "guard", "CG-2"],
  ["whales", "Top-10 holder concentration", "Measure the supply held by the largest wallets.", "wallet", "CG-3"],
  ["flow", "Onchain trade flow", "Check the balance of buy and sell volume.", "trace", "CG-4"]
];
let mode = "dd";
let drafts = {};
let data = null;
let request = null;
let drawerRequest = null;
let phase = "ready";
let restoring = false;
let missionSearch;
const escapeMap = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => escapeMap[c]);
const icon = id => `<svg aria-hidden="true"><use href="#${id}"></use></svg>`;
const num = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
const format = (value, digits = 2) => num(value) ? Number(value).toLocaleString("en-US", { maximumFractionDigits: digits }) : "—";
const usd = value => num(value) ? `$${format(value, Math.abs(value) > 0 && Math.abs(value) < 1 ? 9 : 2)}` : "—";
const pct = value => num(value) ? `${format(value, 3)}%` : "—";
const change = v => num(v) ? `${v > 0 ? "+" : ""}${pct(v)}` : "—";
const short = value => value?.length > 16 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value;
const utc = value => {
  const d = new Date(value || "");
  return Number.isNaN(d.getTime()) ? "Time unavailable" : d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
};
function hasSource(id) { return data?.trace?.some(step => step.sourceId === id); }
function cite(id) {
  if (!id) return "";
  return `<button type="button" class="source" data-cite="${esc(id)}" ${hasSource(id) ? `aria-label="Inspect source ${esc(id)}"` : 'disabled title="Source step unavailable in this run"'}>[${esc(id)}]</button>`;
}
const citations = ids => (ids || []).map(cite).join("");
const tone = state => ({ PASS: "good", APPROVE: "good", COMPLIANT: "good", FAIL: "bad", BLOCK: "bad", WARN: "warn", CAUTION: "warn", REBALANCE_NEEDED: "warn", INCOMPLETE: "warn" })[state] || "neutral";
const badge = state => `<span class="badge ${tone(state)}">${esc(state.replaceAll("_", " "))}</span>`;
function link(label, url) {
  try {
    const target = new URL(url);
    if (target.protocol !== "https:") return "";
    return `<a class="ext" href="${esc(target.href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon("arrow")}</a>`;
  } catch { return ""; }
}
function heading(title, glyph, end = "") {
  return `<div class="section-head"><h2>${icon(glyph)}${title}</h2>${end}</div>`;
}
function metric(label, value, source = "") {
  return `<div class="metric"><dt>${label} ${cite(source)}</dt><dd>${esc(value)}</dd></div>`;
}
function diagram(mission) {
  const [input1, input2, output, processor] = mission.diagram;
  return `<div class="schematic"><svg viewBox="0 0 640 150" role="img" aria-label="${input1} and ${input2} feed the ${processor} to produce the ${output}.">
    <g fill="none" stroke="#8daaf2" stroke-width="1.3"><path d="M178 48h44l23 23h34M178 99h44l23-23h34M365 74h83"/><path d="m439 70 5 4-5 4"/></g>
    <g fill="#fff" stroke="#bfcef0"><rect x="53" y="33" width="125" height="30" rx="4"/><rect x="53" y="84" width="125" height="30" rx="4"/><rect x="448" y="57" width="139" height="34" rx="4"/></g>
    <g fill="#1d4ed8"><circle cx="179" cy="48" r="3"/><circle cx="179" cy="99" r="3"/><circle cx="448" cy="74" r="3"/></g>
    <g fill="none" stroke="#4167bd" stroke-width="1.5"><ellipse cx="70" cy="44" rx="5" ry="2"/><path d="M65 44v8q5 4 10 0v-8m-10 4q5 4 10 0m-11 51h3l2-5 3 10 2-6h3"/><path d="M465 69h10v11h-10zM468 73h4m-4 3h3"/></g>
    <g class="diagram-label"><text x="84" y="52">${input1}</text><text x="84" y="103">${input2}</text><text x="484" y="79">${output}</text></g>
    <g stroke-linejoin="round"><path d="m262 90 55-29 59 29-55 31z" fill="#e2ebff" stroke="#97b2ef"/><path d="m262 85 55-29 59 29-55 31z" fill="#f6f9ff" stroke="#88a5df"/>
    <path d="m266 75 51-27 55 27v6l-51 28-55-28z" fill="#a8c2ff" stroke="#7196ed"/><path d="m266 75 51-27 55 27-51 28z" fill="#d8e6ff" stroke="#7a9fea"/>
    <path d="m270 59 47-25 51 25v11l-47 26-51-26z" fill="#1b48c1" stroke="#1b48c1"/><path d="m270 59 47-25 51 25-47 26z" fill="#386cf0" stroke="#285cde"/>
    <path d="m285 59 32-17 36 17-32 18z" fill="none" stroke="#91b3ff"/><path d="m301 56 7-4 12 8 1 7zm11-6 16-8-2 7-6 4 5 4-2 6z" fill="#fff"/>
    <g fill="#c5d7ff"><circle cx="278" cy="69" r="1.2"/><circle cx="283" cy="72" r="1.2"/><circle cx="288" cy="75" r="1.2"/></g></g>
    <text x="320" y="139" text-anchor="middle" class="diagram-caption">${processor.toUpperCase()}</text>
  </svg></div>`;
}
function readLocation() {
  // A skip link can fire popstate. Only changed mission parameters warrant a new run.
  if (missionSearch === location.search) return;
  missionSearch = location.search;
  const q = new URLSearchParams(location.search);
  const candidate = q.get("mode");
  mode = Object.hasOwn(missions, candidate) ? candidate : "dd";
  const threshold = (key, fallback) => num(q.get(key)) && +q.get(key) >= 0 && +q.get(key) <= 100 ? q.get(key) : fallback;
  drafts = {
    dd: { query: q.get("query")?.trim() || "CRCLx", orderUsd: num(q.get("orderUsd")) && +q.get("orderUsd") >= 100 ? String(Number(q.get("orderUsd"))) : "10000" },
    movers: {},
    treasury: { address: q.get("address") || defaultAddress, minStablePct: threshold("minStablePct", "30"), maxSingleAssetPct: threshold("maxSingleAssetPct", "50") }
  };
  showMission();
  restoring = true;
  try { $("#command").requestSubmit(); } finally { restoring = false; }
}
function writeLocation() {
  const url = new URL(location.href);
  url.search = new URLSearchParams({ mode, ...drafts[mode] }).toString();
  if (location.search !== url.search) history[restoring ? "replaceState" : "pushState"](null, "", url);
  missionSearch = location.search;
}
function command() {
  const draft = drafts[mode];
  const run = `<button class="run" type="submit">${icon("play")}${missions[mode].action}</button>`;
  if (mode === "movers") return run;
  if (mode === "treasury") return `<div class="address-line"><label class="field">Solana wallet or treasury address<input name="address" required pattern="[1-9A-HJ-NP-Za-km-z]{32,44}" title="Enter a base58 Solana address" value="${esc(draft.address)}" spellcheck="false"></label><button class="small-btn" type="button" data-wallet="choose">${icon("wallet")}Connect Phantom / Solflare</button></div><div class="wallet-choice"></div><p class="small-note wallet-feedback" role="status"></p>
    <div class="command-row treasury-fields"><label class="field">Min Stablecoin Runway %<input name="minStablePct" type="number" min="0" max="100" step="any" required value="${esc(draft.minStablePct)}"></label><label class="field">Max Single Volatile Asset %<input name="maxSingleAssetPct" type="number" min="0" max="100" step="any" required value="${esc(draft.maxSingleAssetPct)}"></label>${run}</div>`;
  const sizes = new Set(["1000", "10000", "50000", "250000", draft.orderUsd]);
  return `<div class="command-row"><label class="field">Token symbol or mint<span class="input-wrap">${icon("search")}<input name="query" aria-label="Token symbol or mint" value="${esc(draft.query)}" maxlength="128" required pattern=".*\\S.*" spellcheck="false" autocomplete="off"></span></label><label class="field order">Order size<select name="orderUsd">${[...sizes].map(n => `<option value="${esc(n)}" ${n === draft.orderUsd ? "selected" : ""}>${usd(n)}</option>`).join("")}</select></label>${run}</div>
    <div class="quick"><span>Quick test</span>${presets.map(s => `<button type="button" data-preset="${s}" class="${s === draft.query ? "selected" : ""}">${s}</button>`).join("")}</div>`;
}
function closeDrawers() {
  drawerRequest?.abort();
  for (const el of $$(".interfaces details")) {
    el.open = false;
    el.querySelector(".drawer").replaceChildren();
  }
}
function showMission() {
  request?.abort();
  request = null;
  closeDrawers();
  data = null;
  phase = "ready";
  const mission = missions[mode];
  $("#mission-title").textContent = mission.title;
  $("#blink-label").textContent = mode === "dd" ? "Solana Blink JSON" : "Solana Blink · SOL guard example";
  $("#mission-description").textContent = mission.description;
  $("#mission-icon").innerHTML = icon(mission.icon);
  $("#blueprint").innerHTML = diagram(mission);
  $("#command").innerHTML = command();
  for (const btn of $$("[data-mode]")) {
    if (btn.dataset.mode === mode) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }
  $("#feedback").replaceChildren();
  $("#results").innerHTML = mode === "dd" ? checks() : "";
  renderLedger();
}
function renderLedger() {
  const mission = missions[mode];
  const phases = { ready: "Standby", loading: "Running", error: "Failed", done: "Complete" };
  $("#trace-state").textContent = phases[phase];
  $("#ledger").innerHTML = data ? data.trace.map(step => `<li class="step" tabindex="-1" data-source="${esc(step.sourceId)}"><span class="step-number" aria-label="Step ${esc(step.step)}">${esc(step.step)}</span><div class="step-top"><span class="overline">Step ${esc(step.step)}</span><span class="source">[${esc(step.sourceId)}]</span></div>
    <h3>${esc(mission.steps[step.step - 1] || step.tool)}</h3><span class="toolname">${esc(step.tool)}</span><code class="endpoint">${esc(step.endpoint)}</code><p>${esc(step.summary)}</p>
    <div class="step-meta"><span>${esc(step.status)} · ${step.cached ? "cached" : format(step.latencyMs) + " ms"}</span><time datetime="${esc(step.fetchedAt)}">${esc(utc(step.fetchedAt))}</time></div></li>`).join("")
    : mission.steps.map((name, i) => `<li class="step"><span class="step-number">${String(i + 1).padStart(2, "0")}</span><h3>${name}</h3><span class="time">${mission.sources[i]} · ${mode === "treasury" && i === 2 ? "Policy engine" : mission.sources[i].startsWith("RPC") ? "Solana Mainnet RPC" : "CoinGecko Pro API"}</span></li>`).join("");
  $("#trace-note").textContent = data ? `${data.trace.length} recorded steps · ${utc(data.generatedAt)}` : phase === "error" ? "Planned tools. No execution trace was returned." : phase === "loading" ? "Request in progress. Waiting for the tool trace." : "Planned tools. Run the mission to inspect endpoints and source timestamps.";
}
function checks() {
  const rows = rules.map(([id, label, description, glyph, source]) => {
    const check = data?.guard?.checks.find(c => c.id === id);
    const sourceId = check?.sourceId || source;
    const verified = check && hasSource(sourceId);
    const detail = verified ? check.detail : data ? "Evidence for this check was unavailable in this run." : description;
    const status = verified ? badge(check.status) : `<span class="idle-label">${data ? "Unavailable" : "Pending"}</span>`;
    return `<div class="guard-row"><span class="check-icon">${icon(glyph)}</span><div><h3>${esc(check?.label || label)}</h3><p>${esc(detail)}</p></div><div class="row-end">${status}${data ? cite(sourceId) : ""}</div></div>`;
  }).join("");
  return `<section class="panel">${heading("Guardrail checks", "list", '<span class="set-count">5 rules</span>')}<div class="guard-list">${rows}</div></section>`;
}
function evidence(d) {
  const f = d.tradeFlow;
  const buyShare = num(f.buySharePct) ? `<div class="bar" role="img" aria-label="${pct(f.buySharePct)} buy volume"><span style="width:${Math.min(100, Math.max(0, Number(f.buySharePct)))}%"></span></div>` : "";
  const trades = f.recentTrades.map(t => `<div class="table-row"><span>${esc(t.kind)} · ${usd(t.volumeUsd)}<br><span class="time">${utc(t.timestamp)}</span></span>${t.txHash ? link(short(t.txHash), `https://solscan.io/tx/${encodeURIComponent(t.txHash)}`) : ""}</div>`).join("");
  const holders = d.topHolders.map(h => `<div class="table-row"><span title="${esc(h.address)}">${esc(h.rank)} · ${esc(h.label || short(h.address))}</span><span class="mono">${pct(h.percentage)}</span></div>`).join("");
  return `<section class="panel">${heading("Microstructure evidence", "layers")}<div class="panel-body evidence">
    <div><h3>Live swap flow ${cite("CG-4")}</h3>${hasSource("CG-4") ? `<p class="small-note">${format(f.scannedCount)} scanned swaps · ${format(f.whaleTradesCount)} whale swaps</p>${buyShare}<div class="between small-note"><span>Buy ${usd(f.buyVolUsd)}</span><span>Sell ${usd(f.sellVolUsd)}</span></div><details class="list-toggle"><summary>Recent trades (${f.recentTrades.length})</summary>${trades || '<p class="small-note">No swaps returned.</p>'}</details>` : '<p class="small-note">Swap evidence unavailable.</p>'}</div>
    <div><h3>Top-10 holder concentration ${cite("CG-3")}</h3><p class="small-note">${num(d.token.top10Pct) ? pct(d.token.top10Pct) + " of tracked supply" : "Holder share unavailable."}</p>${holders ? `<details class="list-toggle"><summary>Inspect ${d.topHolders.length} holders</summary>${holders}</details>` : ""}</div></div></section>`;
}
function dueDiligence(d) {
  const { token, guard } = d;
  const reference = hasSource("CG-5") ? "CG-5" : d.primaryPool ? "CG-1" : "";
  const memo = guard.memo.map(m => `<article class="memo"><h3>${esc(m.heading)}</h3><p>${esc(m.text)} ${citations(m.citations)}</p></article>`).join("");
  return `<section class="panel verdict ${tone(guard.decision)}"><div class="verdict-main"><div><div class="overline">Trade guard verdict</div><h2 class="decision">${esc(guard.decision)}</h2><p class="small-note">${esc(token.name)} · ${esc(token.symbol)} · ${usd(d.orderUsd)} order</p></div><div class="price"><strong>${reference ? usd(token.priceUsd) : "—"}</strong>${cite(reference)}<p class="small-note">${reference ? change(token.change24h) : "—"} · 24h</p></div></div>
    <dl class="metrics">${metric("Est. impact", pct(guard.impactPct), "CG-1")}${metric("1% impact size", usd(guard.maxSafeTradeUsd), "CG-1")}${metric("GT security score", num(token.gtScore) ? format(token.gtScore) + "/100" : "—", "CG-2")}${metric("Top 10 holders", pct(token.top10Pct), "CG-3")}</dl>
    <div class="link-row"><span class="small-note" title="${esc(token.mint)}">${esc(short(token.mint))} · ${guard.decision === "BLOCK" ? "Swap link withheld" : "Model estimate only"}</span>${link("Review on Jupiter", d.links.jupiter)}${link("Solscan", d.links.solscan)}</div></section>
    ${checks()}<section class="panel">${heading("Grounded agent research memo", "doc", '<button class="small-btn" data-copy>Copy Cited Memo</button>')}<div class="panel-body">${memo}<p id="copy-state" class="small-note" role="status"></p></div></section>${evidence(d)}`;
}
function marketScan(d) {
  const cards = d.movers.map(m => `<article class="panel mover"><div class="between"><h3>${esc(m.name)}</h3>${cite("CG-1")}</div><p class="small-note">${esc(m.dex)} · ${usd(m.priceUsd)}</p>
    <dl class="metrics">${metric("24h change", change(m.change24h))}${metric("Vol / TVL", format(m.turnover) + "×")}${metric("Buy / sell", num(m.buyPct) ? `${pct(m.buyPct)} / ${pct(100 - m.buyPct)}` : "—")}</dl>
    <h4 class="subhead">Signals to investigate</h4><ul class="driver">${m.drivers.map(driver => `<li>${esc(driver)} ${citations(m.citations.filter(id => /sector context/i.test(driver) ? id === "CG-3" : id === "CG-1"))}</li>`).join("")}</ul>${m.mint ? `<button class="small-btn" data-dd="${esc(m.mint)}">Run DD Guard →</button>` : ""}</article>`).join("");
  return `<section><div class="section-head"><h2>Trending Solana movers</h2><span class="set-count">${d.movers.length} pools</span></div><div class="mover-grid">${cards || '<p class="small-note">No trending pools returned.</p>'}</div></section><section class="panel">${heading("Solana ecosystem benchmarks", "scan", cite("CG-2"))}<div class="benchmarks">${d.ecosystemBenchmarks.map(b => `<div class="bench"><strong>${esc(b.symbol)}</strong><span class="mono">${usd(b.priceUsd)}</span><small>${change(b.change24h)} · 24h</small></div>`).join("")}</div></section>`;
}
function treasury(d) {
  const p = d.policy;
  return `<section class="panel verdict ${tone(p.status)}"><div class="verdict-main"><div><div class="overline">Treasury policy compliance ${cite("POLICY-1")}</div><h2 class="decision">${esc(p.status.replaceAll("_", " "))}</h2><p class="small-note mono" title="${esc(d.address)}">${esc(short(d.address))}</p><p class="small-note">${p.pricedCount} of ${p.holdings.length} balances priced · rules use priced holdings only</p></div>${link("Solscan", d.links.solscan)}</div>
    <dl class="metrics">${metric("Priced value", usd(d.totalValueUsd), "CG-1")}${metric("Stablecoin runway", pct(p.stablePct), "POLICY-1")}${metric("Stablecoin value", usd(p.stableUsd), "CG-1")}</dl>
    ${p.breaches.length ? `<div class="panel-body">${p.breaches.map(b => `<div class="item"><h3>${esc(b.rule)} ${cite(b.sourceId)}</h3><p>${esc(b.detail)}</p></div>`).join("")}</div>` : ""}</section>
    <section class="panel">${heading("Onchain holdings", "wallet", citations(["RPC-1", "CG-1"]))}<div class="panel-body"><table class="holdings"><thead><tr><th>Asset</th><th>Balance</th><th>Price</th><th>Value</th><th>Share</th></tr></thead><tbody>${p.holdings.map(h => `<tr><td title="${esc(h.name)} · ${esc(h.mint)}">${esc(h.symbol)}</td><td>${format(h.amount, 6)}</td><td>${usd(h.priceUsd)}</td><td>${usd(h.valueUsd)}</td><td>${pct(h.sharePct)}</td></tr>`).join("")}</tbody></table></div></section>
    <section class="panel">${heading("Separate rebalance scenarios", "doc", cite("POLICY-1"))}<div class="panel-body"><p class="small-note">Each scenario starts from the current balance. Do not add the amounts together.</p>${p.proposals.map(o => `<article class="item"><h3>${esc(o.action)}</h3><p>${esc(o.rationale)}</p>${link("Review on Jupiter", o.jupiterUrl)}</article>`).join("") || '<p class="small-note">No rebalance proposed for this audit.</p>'}</div></section>`;
}
function captureDraft() {
  drafts[mode] = Object.fromEntries(new FormData($("#command")));
  if (mode === "dd") drafts.dd.query = drafts.dd.query.trim();
  if (mode === "treasury") drafts.treasury.address = drafts.treasury.address.trim();
}
async function fetchJson(path, controller, rpcMethod = null) {
  const timer = setTimeout(() => controller.abort(new DOMException("The request timed out. Run it again.", "TimeoutError")), 45000);
  try {
    const options = rpcMethod ? {
      method: "POST",
      headers: { Accept: "application/json, text/event-stream", "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: rpcMethod, params: {} }),
    } : { headers: { Accept: "application/json" } };
    const response = await fetch(path, { ...options, signal: controller.signal });
    if (!response.headers.get("content-type")?.includes("json")) throw new Error(`Expected JSON from the local API (HTTP ${response.status}).`);
    const payload = await response.json();
    if (!response.ok || payload.ok === false) throw new Error(payload.error || payload.message || `HTTP ${response.status}`);
    return payload;
  } finally {
    clearTimeout(timer);
  }
}
async function run(event) {
  event.preventDefault();
  captureDraft();
  writeLocation();
  request?.abort();
  const controller = new AbortController();
  request = controller;
  closeDrawers();
  const form = $("#command");
  const action = form.querySelector(".run");
  action.disabled = true;
  action.textContent = "Running…";
  data = null;
  phase = "loading";
  renderLedger();
  $("#results").replaceChildren();
  $("#feedback").innerHTML = '<div class="notice">Waiting for the agent to return its evidence and execution trace…</div>';
  try {
    const payload = await fetchJson(`/api/agent/run?${new URLSearchParams({ mode, ...drafts[mode] })}`, controller);
    if (request !== controller) return;
    if (!payload.ok || payload.mode !== mode || !Array.isArray(payload.trace)) throw new Error("The agent returned an incomplete response.");
    data = payload;
    $("#results").innerHTML = ({ dd: dueDiligence, movers: marketScan, treasury })[mode](payload);
    phase = "done";
    $("#feedback").replaceChildren();
  } catch (error) {
    if (request !== controller) return;
    phase = "error";
    data = null;
    const message = error.message === "fetch failed" ? "The agent could not reach an upstream data source. Run the mission again to retry." : error.message;
    $("#feedback").innerHTML = `<div class="notice error"><strong>Mission could not finish</strong>${esc(message)}</div>`;
    $("#results").innerHTML = mode === "dd" ? checks() : "";
  } finally {
    if (request === controller) {
      action.disabled = false;
      action.innerHTML = `${icon("play")}${missions[mode].action}`;
      renderLedger();
      request = null;
    }
  }
}
function blinkPath() {
  if (data?.links?.blinkUrl) {
    const url = new URL(data.links.blinkUrl, location.origin);
    if (url.pathname === "/api/actions/guard") return url.pathname + url.search;
  }
  return "/api/actions/guard?" + new URLSearchParams(mode === "dd" ? drafts.dd : { query: "SOL", orderUsd: "10000" });
}
async function loadDrawer(details) {
  drawerRequest?.abort();
  const controller = new AbortController();
  drawerRequest = controller;
  const body = details.querySelector(".drawer");
  const path = details.id === "tools" ? "/api/agent/tools" : details.id === "mcp" ? "/api/mcp" : blinkPath();
  body.innerHTML = `<code class="endpoint">${esc(path)}</code><p role="status">Loading JSON…</p>`;
  try {
    const value = await fetchJson(path, controller, details.id === "mcp" ? "tools/list" : null);
    if (drawerRequest !== controller || !details.open) return;
    body.innerHTML = `<code class="endpoint">${esc(path)}</code><pre tabindex="0" aria-label="JSON response">${esc(JSON.stringify(value, null, 2))}</pre>`;
    details.scrollIntoView({ block: "nearest" });
  } catch (err) {
    if (drawerRequest !== controller || !details.open) return;
    body.innerHTML = `<code class="endpoint">${esc(path)}</code><p role="status">Could not load JSON. ${esc(err.message)}</p><button class="small-btn" data-retry="${details.id}">Retry</button>`;
  }
}
async function connectWallet(choice) {
  const feedback = $(".wallet-feedback");
  const options = {};
  const phantom = window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);
  if (phantom?.connect) options.Phantom = phantom;
  if (window.solflare?.connect) options.Solflare = window.solflare;
  if (!Object.keys(options).length) {
    feedback.textContent = "No wallet detected. Open this page in Phantom or Solflare, or enter your public address.";
    return;
  }
  if (choice === "choose" && Object.keys(options).length > 1) {
    $(".wallet-choice").innerHTML = Object.keys(options).map(name => `<button type="button" class="small-btn" data-wallet="${name}">${name}</button>`).join(" ");
    return;
  }
  const provider = options[choice] || Object.values(options)[0];
  const trigger = $('[data-wallet="choose"]');
  trigger.disabled = true;
  $(".wallet-choice").replaceChildren();
  feedback.textContent = "Waiting for wallet connection…";
  try {
    const connection = await provider.connect();
    const address = (provider.publicKey || connection?.publicKey)?.toString();
    if (!address) throw new Error("Wallet returned no public address.");
    if (!trigger.isConnected) return;
    $('[name="address"]').value = address;
    captureDraft();
    feedback.textContent = `Connected ${short(address)}. Select Audit Treasury to use this address.`;
  } catch (err) {
    feedback.textContent = err.code === 4001 ? "Wallet connection declined." : `Wallet connection failed. ${err.message || ""}`;
  } finally {
    trigger.disabled = false;
  }
}
async function copyMemo() {
  if (!data?.guard) return;
  const status = $("#copy-state");
  const memo = data.guard.memo.map(m => `${m.heading}\n${m.text} ${m.citations.map(id => `[${id}]${hasSource(id) ? "" : " (source unavailable)"}`).join(" ")}`);
  const sources = data.trace.map(s => `[${s.sourceId}] ${s.tool} · ${s.endpoint} · ${utc(s.fetchedAt)}`);
  const text = [`${data.token.symbol} · ${data.token.mint} · ${usd(data.orderUsd)} order · ${data.guard.decision} · ${utc(data.generatedAt)}`, ...memo, sources.join("\n")].join("\n\n");
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Cited memo copied.";
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.style.width = "100%";
    field.setAttribute("aria-label", "Cited memo to copy");
    status.replaceChildren("Select and copy the memo below.", field);
    field.select();
  }
}
$("#command").addEventListener("submit", run);
$("#command").addEventListener("input", () => {
  captureDraft();
  if (mode === "dd") {
    for (const btn of $$("[data-preset]")) btn.classList.toggle("selected", btn.dataset.preset.toUpperCase() === drafts.dd.query.toUpperCase());
  }
});
for (const detail of $$(".interfaces details")) {
  detail.addEventListener("toggle", () => {
    if (!detail.open) {
      detail.querySelector(".drawer").replaceChildren();
      return;
    }
    for (const other of $$(".interfaces details")) if (other !== detail) other.open = false;
    loadDrawer(detail);
  });
}
document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button || button.disabled) return;
  const action = button.dataset;
  if (action.mode && action.mode !== mode) {
    captureDraft();
    mode = action.mode;
    showMission();
    writeLocation();
    $("#command").requestSubmit();
  } else if (action.preset) {
    const input = $('[name="query"]');
    input.value = action.preset;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    $("#command").requestSubmit();
  } else if (action.dd) {
    mode = "dd";
    drafts.dd.query = action.dd;
    showMission();
    $("#command").requestSubmit();
    $("#workspace").scrollIntoView();
  } else if (action.cite) {
    const target = $$(".step[data-source]").find(el => el.dataset.source === action.cite);
    if (!target) return;
    for (const step of $$(".step.active")) step.classList.remove("active");
    target.classList.add("active");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  } else if (action.open) {
    const detail = document.getElementById(action.open);
    detail.open = true;
    detail.querySelector("summary").focus({ preventScroll: true });
    detail.scrollIntoView({ block: "nearest" });
  } else if (action.retry) {
    loadDrawer(document.getElementById(action.retry));
  } else if (action.wallet) {
    connectWallet(action.wallet);
  } else if (Object.hasOwn(action, "copy")) {
    copyMemo();
  }
});
window.addEventListener("popstate", readLocation);
readLocation();

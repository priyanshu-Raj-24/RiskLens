const STEPS = [
  ["index.html", "1. Profile"],
  ["upload.html", "2. Upload"],
  ["health.html", "3. Health"],
  ["fix.html", "4. Fix"],
  ["proof.html", "5. Proof"],
];

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fmtINR(v, signed = false) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  const n = Math.round(Number(v));
  const sign = signed ? (n > 0 ? "+" : n < 0 ? "−" : "") : (n < 0 ? "−" : "");
  return `${sign}₹${Math.abs(n).toLocaleString("en-IN")}`;
}

function fmtPct(v, fallback = "not applicable") {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return fallback;
  return `${Number(v).toFixed(1).replace(/\.0$/, "")}%`;
}

function scoreTone(v) {
  if (v >= 75) return "good";
  if (v >= 45) return "warn";
  return "bad";
}

function loadJSON(key) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function apiFetch(url, body) {
  const res = await fetch(
    url,
    body !== undefined
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined
  );
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Unexpected response (status ${res.status}). Check both terminals.`);
  }
  if (!res.ok || data.error) {
    throw new Error(data.error || `Request failed (status ${res.status})`);
  }
  return data;
}

function hasProfile() {
  const p = loadJSON("profile");
  return Boolean(p && p.profile && p.target_equity !== undefined && p.tolerance !== undefined);
}

function hasPortfolio() {
  const p = loadJSON("portfolio");
  return Boolean(
    p &&
    Array.isArray(p.holdings) &&
    p.holdings.length > 0 &&
    (!p.errors || p.errors.length === 0)
  );
}

function isStepComplete(file) {
  if (file === "index.html") return hasProfile();
  if (file === "upload.html") return hasProfile() && hasPortfolio();
  if (file === "health.html") return isStepComplete("upload.html") && sessionStorage.getItem("healthDone") === "1";
  if (file === "fix.html") return isStepComplete("health.html") && sessionStorage.getItem("fixDone") === "1";
  if (file === "proof.html") return isStepComplete("fix.html");
  return false;
}

const GATE_MESSAGES = {
  "index.html": "Complete your risk profile first before moving to the next screen.",
  "upload.html": "Upload a valid portfolio CSV before viewing your health score.",
  "health.html": "Complete the health score check before viewing the rebalance fix.",
  "fix.html": "Run the portfolio fix first before viewing the proof screen.",
};

function firstIncompleteBefore(activeFile) {
  const idx = STEPS.findIndex(([href]) => href === activeFile);
  for (let i = 0; i < idx; i++) {
    const href = STEPS[i][0];
    if (!isStepComplete(href)) {
      return { href, message: GATE_MESSAGES[href] || "Complete the previous step first." };
    }
  }
  return null;
}

function invalidateFrom(stage) {
  if (stage === "upload") {
    sessionStorage.removeItem("portfolio");
  }
  if (stage === "profile" || stage === "upload" || stage === "health") {
    sessionStorage.removeItem("healthDone");
    sessionStorage.removeItem("fixDone");
  } else if (stage === "fix") {
    sessionStorage.removeItem("fixDone");
  }
}

function refreshStepper(activeFile) {
  const nav = document.querySelector("nav.stepper");
  if (!nav) return;
  const activeIdx = STEPS.findIndex(([href]) => href === activeFile);
  nav.innerHTML = STEPS.map(([href, label], i) => {
    const done = isStepComplete(href);
    if (i === activeIdx) {
      return `<span class="step active" aria-current="step">${label}</span>`;
    }
    // Allow clicking only backward to earlier completed steps; never move forward via the top bar
    if (i < activeIdx) {
      return `<a href="${href}" class="${done ? "done" : ""}">${label}</a>`;
    }
    const cls = done ? "step done-locked" : "step locked";
    return `<span class="${cls}" aria-disabled="true" title="Use the button below to move forward">${label}</span>`;
  }).join("");
}

function initShell(activeFile) {
  const blocked = firstIncompleteBefore(activeFile);
  if (blocked) {
    sessionStorage.setItem("gateMsg", blocked.message);
    window.location.replace(blocked.href);
    return false;
  }

  const gateMsg = sessionStorage.getItem("gateMsg");
  if (gateMsg) sessionStorage.removeItem("gateMsg");

  const top = document.getElementById("shell-top");
  if (top) {
    top.innerHTML = `
      <header class="brand">
        <a class="logo" href="index.html">RiskLens · Portfolio Health Check</a>
        <span class="tagline">Every number comes from tested code; AI only explains it.</span>
      </header>
      <nav class="stepper" aria-label="Demo steps"></nav>
      ${gateMsg ? `<div class="banner warn" id="gate-banner">${escapeHtml(gateMsg)}</div>` : ""}`;
    refreshStepper(activeFile);
  }
  const foot = document.getElementById("shell-foot");
  if (foot) {
    foot.innerHTML = `
      <footer class="disclaimer">
        Educational tool, not investment advice. Past performance does not predict future returns. Figures exclude taxes and trading costs.
      </footer>`;
  }
  return true;
}

function renderDrawdownSVG(dates, seriesList) {
  const valid = seriesList.filter((s) => Array.isArray(s.values) && s.values.length > 1);
  if (!valid.length || !Array.isArray(dates) || dates.length < 2) {
    return `<p class="muted">Drawdown chart unavailable (not enough March 2020 data).</p>`;
  }
  const W = 720, H = 250, P = { t: 18, r: 20, b: 34, l: 48 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const maxY = Math.max(10, Math.ceil(Math.max(...valid.flatMap((s) => s.values)) / 5) * 5);
  const n = dates.length;
  const x = (i) => P.l + (i / (n - 1)) * iw;
  const y = (v) => P.t + (v / maxY) * ih; // 0% at top, larger fall further down

  const ticks = 4;
  let grid = "";
  for (let i = 0; i <= ticks; i++) {
    const val = (maxY / ticks) * i;
    const yy = y(val);
    grid += `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="#e2e8f0" stroke-width="1"/>`;
    grid += `<text x="${P.l - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#5b6778">${val === 0 ? "0%" : "-" + val.toFixed(0) + "%"}</text>`;
  }

  const xLabels = [0, Math.floor((n - 1) / 2), n - 1].map((idx) =>
    `<text x="${x(idx)}" y="${H - 10}" text-anchor="${idx === 0 ? "start" : idx === n - 1 ? "end" : "middle"}" font-size="11" fill="#5b6778">${escapeHtml(dates[idx])}</text>`
  ).join("");

  const paths = valid.map((s) => {
    const d = s.values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const dash = s.dash ? `stroke-dasharray="${s.dash}"` : "";
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.2}" ${dash} />`;
  }).join("");

  const legend = valid.map((s) =>
    `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:16px;font-size:0.84rem;">
      <span style="display:inline-block;width:14px;height:3px;background:${s.color};"></span>${escapeHtml(s.label)}
    </span>`
  ).join("");

  return `
    <div style="margin-bottom:8px;">${legend}</div>
    <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="March 2020 drawdown chart">
        ${grid}${paths}${xLabels}
      </svg>
    </div>`;
}

function renderAssetDonutSVG(assetMix, targetEquity) {
  const palette = {
    equity: "#1d4ed8",
    debt: "#16a34a",
    gold: "#d97706",
    cash: "#64748b",
  };
  const items = ["equity", "debt", "gold", "cash"]
    .map((k) => ({ key: k, pct: Number(assetMix?.[k]?.pct || 0), val: Number(assetMix?.[k]?.value || 0), color: palette[k] }));
  const totalPct = items.reduce((s, x) => s + x.pct, 0) || 1;
  const r = 52, c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = items.filter((x) => x.pct > 0).map((x) => {
    const len = (x.pct / totalPct) * c;
    const el = `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${x.color}" stroke-width="20" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 70 70)" />`;
    offset += len;
    return el;
  }).join("");

  const legend = items.map((x) =>
    `<div style="display:flex;justify-content:space-between;gap:14px;font-size:0.88rem;margin:4px 0;">
      <span style="display:inline-flex;align-items:center;gap:7px;text-transform:capitalize;">
        <span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${x.color};"></span>${x.key}
      </span>
      <span><strong>${x.pct.toFixed(1)}%</strong> <span class="muted">(${fmtINR(x.val)})</span></span>
    </div>`
  ).join("");

  return `
    <div style="display:flex;align-items:center;gap:22px;flex-wrap:wrap;">
      <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Asset allocation donut chart">
        <circle cx="70" cy="70" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="20"/>
        ${arcs}
        <text x="70" y="67" text-anchor="middle" font-size="11" fill="#5b6778">Target eq</text>
        <text x="70" y="84" text-anchor="middle" font-size="15" font-weight="700" fill="#182230">${escapeHtml(targetEquity)}%</text>
      </svg>
      <div style="flex:1;min-width:200px;">${legend}</div>
    </div>`;
}

function renderFrontierSVG(frontier) {
  if (!frontier || !frontier.available || !frontier.curve || frontier.curve.length < 2) {
    return `<p class="muted">${escapeHtml(frontier?.reason || "Efficient frontier unavailable.")}</p>`;
  }
  const pts = [...frontier.curve, ...(frontier.markers || [])];
  const minX = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.vol)) - 1.5));
  const maxX = Math.ceil(Math.max(...pts.map((p) => p.vol)) + 1.5);
  const minY = Math.floor(Math.min(...pts.map((p) => p.ret)) - 2);
  const maxY = Math.ceil(Math.max(...pts.map((p) => p.ret)) + 2);
  const W = 720, H = 260, P = { t: 20, r: 24, b: 40, l: 54 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const x = (v) => P.l + ((v - minX) / (maxX - minX || 1)) * iw;
  const y = (r) => P.t + ih - ((r - minY) / (maxY - minY || 1)) * ih;

  let grid = "";
  for (let i = 0; i <= 4; i++) {
    const rv = minY + ((maxY - minY) / 4) * i;
    const yy = y(rv);
    grid += `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="#e2e8f0" stroke-width="1"/>`;
    grid += `<text x="${P.l - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#5b6778">${rv.toFixed(0)}%</text>`;
    const xv = minX + ((maxX - minX) / 4) * i;
    const xx = x(xv);
    grid += `<text x="${xx}" y="${H - 18}" text-anchor="middle" font-size="11" fill="#5b6778">${xv.toFixed(0)}%</text>`;
  }

  const curveD = frontier.curve.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.vol).toFixed(1)},${y(p.ret).toFixed(1)}`).join(" ");
  const dots = (frontier.markers || []).map((m) =>
    `<g>
      <circle cx="${x(m.vol).toFixed(1)}" cy="${y(m.ret).toFixed(1)}" r="6" fill="${m.color}" stroke="#fff" stroke-width="1.8"/>
      <text x="${(x(m.vol) + 9).toFixed(1)}" y="${(y(m.ret) + 4).toFixed(1)}" font-size="11" font-weight="600" fill="${m.color}">${escapeHtml(m.label)} (${m.vol}%, ${m.ret}%)</text>
    </g>`
  ).join("");

  return `
    <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Historical efficient frontier chart">
        ${grid}
        <path d="${curveD}" fill="none" stroke="#1d4ed8" stroke-width="2.5"/>
        ${dots}
        <text x="${P.l + iw / 2}" y="${H - 2}" text-anchor="middle" font-size="11" fill="#5b6778">Annualized Volatility (%)</text>
        <text x="14" y="${P.t + ih / 2}" text-anchor="middle" font-size="11" fill="#5b6778" transform="rotate(-90 14 ${P.t + ih / 2})">Annualized Return (%)</text>
      </svg>
    </div>`;
}

function renderBacktestSVG(dates, seriesList) {
  const valid = seriesList.filter((s) => Array.isArray(s.values) && s.values.length > 1);
  if (!valid.length || !Array.isArray(dates) || dates.length < 2) {
    return `<p class="muted">Walk-forward backtest unavailable.</p>`;
  }
  const allVals = valid.flatMap((s) => s.values);
  const minY = Math.floor(Math.min(...allVals) / 5) * 5;
  const maxY = Math.ceil(Math.max(...allVals) / 5) * 5;
  const W = 720, H = 250, P = { t: 18, r: 20, b: 34, l: 50 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const n = dates.length;
  const x = (i) => P.l + (i / (n - 1)) * iw;
  const y = (v) => P.t + ih - ((v - minY) / (maxY - minY || 1)) * ih;

  let grid = "";
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) / 4) * i;
    const yy = y(val);
    grid += `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="#e2e8f0" stroke-width="1"/>`;
    grid += `<text x="${P.l - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#5b6778">₹${val.toFixed(0)}</text>`;
  }
  const xLabels = [0, Math.floor((n - 1) / 2), n - 1].map((idx) =>
    `<text x="${x(idx)}" y="${H - 10}" text-anchor="${idx === 0 ? "start" : idx === n - 1 ? "end" : "middle"}" font-size="11" fill="#5b6778">${escapeHtml(dates[idx])}</text>`
  ).join("");
  const paths = valid.map((s) => {
    const d = s.values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const dash = s.dash ? `stroke-dasharray="${s.dash}"` : "";
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.3}" ${dash} />`;
  }).join("");
  const legend = valid.map((s) =>
    `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:16px;font-size:0.84rem;">
      <span style="display:inline-block;width:14px;height:3px;background:${s.color};"></span>${escapeHtml(s.label)}
    </span>`
  ).join("");

  return `
    <div style="margin-bottom:8px;">${legend}</div>
    <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Walk-forward backtest growth of 100 chart">
        ${grid}${paths}${xLabels}
      </svg>
    </div>`;
}

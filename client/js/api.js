const STEPS = [
  ["index.html", "Risk Profile", "13 questions & cash"],
  ["upload.html", "Holdings", "CSV or manual builder"],
  ["health.html", "Health Check", "Score, radar & risk"],
  ["fix.html", "Analysis & Consensus", "Model diff & analyst views"],
  ["proof.html", "Proof & Backtest", "March 2020 & frontier"],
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
  "health.html": "Complete the health score check before viewing the risk analysis and analyst consensus.",
  "fix.html": "Open the risk analysis screen first before viewing the proof screen.",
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

function refreshSnapshot() {
  const box = document.getElementById("rl-snapshot-body");
  if (!box) return;
  const p = loadJSON("profile");
  const port = loadJSON("portfolio");
  const cash = sessionStorage.getItem("cash");
  box.innerHTML = `
    <div class="rl-snap-row"><span>Profile</span><strong>${p ? escapeHtml(p.profile) : "—"}</strong></div>
    <div class="rl-snap-row"><span>Target equity</span><strong>${p ? `${p.target_equity}%` : "—"}</strong></div>
    <div class="rl-snap-row"><span>Portfolio</span><strong>${port && port.total ? fmtINR(port.total) : "—"}</strong></div>
    <div class="rl-snap-row"><span>Emergency cash</span><strong>${cash !== null && cash !== "" ? fmtINR(cash) : "—"}</strong></div>`;
}

function refreshStepper(activeFile) {
  const nav = document.querySelector("nav.stepper");
  if (!nav) return;
  const activeIdx = STEPS.findIndex(([href]) => href === activeFile);
  nav.innerHTML = STEPS.map(([href, label, desc], i) => {
    const done = isStepComplete(href);
    const dot = done ? "✓" : String(i + 1);
    const inner = `<span class="step-dot">${dot}</span><span class="step-meta"><span class="step-title">${label}</span><span class="step-desc">${desc || ""}</span></span>`;
    if (i === activeIdx) {
      return `<span class="step active" aria-current="step">${inner}</span>`;
    }
    // Allow clicking only backward to earlier completed steps; never move forward via the top/side bar
    if (i < activeIdx) {
      return `<a href="${href}" class="${done ? "done" : ""}">${inner}</a>`;
    }
    const cls = done ? "step done-locked" : "step locked";
    return `<span class="${cls}" aria-disabled="true" title="Use the button below to move forward">${inner}</span>`;
  }).join("");
  refreshSnapshot();
}

const RL_CHARTS = new Map();
let RL_CHART_SEQ = 0;

function registerChart(cfg) {
  const id = `rl-chart-${++RL_CHART_SEQ}`;
  RL_CHARTS.set(id, cfg);
  return id;
}

function initGlobalTooltip() {
  if (document.getElementById("rl-tooltip")) return;
  const tip = document.createElement("div");
  tip.id = "rl-tooltip";
  tip.className = "rl-tooltip hidden";
  document.body.appendChild(tip);

  const renderTip = (raw) => {
    const lines = String(raw || "").split("\n").filter(Boolean);
    tip.innerHTML = lines.map((line, idx) => {
      if (idx === 0) return `<div class="tt-title">${escapeHtml(line)}</div>`;
      const sep = line.indexOf("||");
      if (sep !== -1) {
        return `<div class="tt-row"><span>${escapeHtml(line.slice(0, sep))}</span><strong>${escapeHtml(line.slice(sep + 2))}</strong></div>`;
      }
      if (line.startsWith("~")) {
        return `<div class="tt-muted">${escapeHtml(line.slice(1))}</div>`;
      }
      return `<div class="tt-line">${escapeHtml(line)}</div>`;
    }).join("");
  };

  const positionTip = (e) => {
    const pad = 14;
    const w = tip.offsetWidth || 220;
    const h = tip.offsetHeight || 80;
    let left = e.clientX + pad;
    let top = e.clientY + pad;
    if (left + w > window.innerWidth - 10) left = e.clientX - w - pad;
    if (top + h > window.innerHeight - 10) top = e.clientY - h - pad;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  };

  let activeChartSvg = null;
  const hideChartOverlay = (svg) => {
    if (!svg) return;
    const line = svg.querySelector(".rl-crosshair");
    if (line) line.setAttribute("visibility", "hidden");
    svg.querySelectorAll(".rl-snap-dot").forEach((d) => d.setAttribute("visibility", "hidden"));
  };

  document.addEventListener("pointermove", (e) => {
    const svg = e.target && e.target.closest ? e.target.closest("svg[data-chart-id]") : null;
    if (activeChartSvg && activeChartSvg !== svg) {
      hideChartOverlay(activeChartSvg);
      activeChartSvg = null;
    }

    if (svg) {
      const cfg = RL_CHARTS.get(svg.getAttribute("data-chart-id"));
      const rect = svg.getBoundingClientRect();
      if (cfg && rect.width > 0 && rect.height > 0) {
        activeChartSvg = svg;
        const sx = ((e.clientX - rect.left) / rect.width) * cfg.W;
        const sy = ((e.clientY - rect.top) / rect.height) * cfg.H;

        if (cfg.type === "timeseries") {
          const frac = Math.max(0, Math.min(1, (sx - cfg.P.l) / cfg.iw));
          const idx = Math.round(frac * (cfg.dates.length - 1));
          const cx = cfg.P.l + (idx / Math.max(1, cfg.dates.length - 1)) * cfg.iw;

          const line = svg.querySelector(".rl-crosshair");
          if (line) {
            line.setAttribute("x1", cx.toFixed(1));
            line.setAttribute("x2", cx.toFixed(1));
            line.setAttribute("visibility", "visible");
          }

          const lines = [cfg.dates[idx]];
          const dots = svg.querySelectorAll(".rl-snap-dot");
          cfg.series.forEach((s, si) => {
            const val = s.values[idx];
            if (val === undefined || val === null) return;
            const cy = cfg.yFn(val);
            if (dots[si]) {
              dots[si].setAttribute("cx", cx.toFixed(1));
              dots[si].setAttribute("cy", cy.toFixed(1));
              dots[si].setAttribute("visibility", "visible");
            }
            lines.push(`${s.label}||${cfg.fmt(val)}`);
          });
          if (cfg.note) lines.push(`~${cfg.note}`);

          renderTip(lines.join("\n"));
          tip.classList.remove("hidden");
          positionTip(e);
          return;
        }

        if (cfg.type === "frontier") {
          let best = null;
          let bestDist = Infinity;
          for (const p of cfg.points) {
            const d = Math.hypot(sx - p.cx, sy - p.cy);
            if (d < bestDist) {
              bestDist = d;
              best = p;
            }
          }
          if (best) {
            const dot = svg.querySelector(".rl-snap-dot");
            if (dot) {
              dot.setAttribute("cx", best.cx.toFixed(1));
              dot.setAttribute("cy", best.cy.toFixed(1));
              dot.setAttribute("fill", best.color || "#10B981");
              dot.setAttribute("visibility", "visible");
            }
            const lines = [
              best.label,
              `Volatility||${best.vol}%`,
              `Historical return||${best.ret}%`,
              "~In-sample only, not a forecast",
            ];
            renderTip(lines.join("\n"));
            tip.classList.remove("hidden");
            positionTip(e);
            return;
          }
        }
      }
    }

    const el = e.target && e.target.closest ? e.target.closest("[data-tip]") : null;
    if (!el || !el.getAttribute("data-tip")) {
      tip.classList.add("hidden");
      return;
    }
    renderTip(el.getAttribute("data-tip"));
    tip.classList.remove("hidden");
    positionTip(e);
  });

  document.addEventListener("pointerleave", () => {
    hideChartOverlay(activeChartSvg);
    activeChartSvg = null;
    tip.classList.add("hidden");
  });
}

function applySavedTheme() {
  const mode = localStorage.getItem("rl-theme") || "light";
  document.documentElement.setAttribute("data-theme", mode === "light" ? "light" : "dark");
  const lbl = document.getElementById("rl-theme-label");
  if (lbl) lbl.textContent = mode === "light" ? "Carbon Dark" : "Warm Stone";
}

function initShell(activeFile) {
  applySavedTheme();
  initGlobalTooltip();
  const blocked = firstIncompleteBefore(activeFile);
  if (blocked) {
    sessionStorage.setItem("gateMsg", blocked.message);
    window.location.replace(blocked.href);
    return false;
  }

  const gateMsg = sessionStorage.getItem("gateMsg");
  if (gateMsg) sessionStorage.removeItem("gateMsg");

  const stepIdx = STEPS.findIndex(([href]) => href === activeFile);
  const currentLabel = stepIdx >= 0 ? STEPS[stepIdx][1] : "Workspace";
  const top = document.getElementById("shell-top");
  if (top) {
    top.innerHTML = `
      <aside class="rl-sidebar" aria-label="RiskLens navigation">
        <a class="rl-brand" href="dashboard.html" aria-label="RiskLens">
          <img src="logo-dark.svg" alt="RiskLens" class="rl-wordmark logo-dark" width="168" height="42">
          <img src="logo-light.svg" alt="RiskLens" class="rl-wordmark logo-light" width="168" height="42">
        </a>
        <div class="rl-rail-label">Workflow</div>
        <nav class="stepper" aria-label="Demo steps"></nav>
        <div class="rl-snapshot">
          <div class="rl-snapshot-title">Session Snapshot</div>
          <div id="rl-snapshot-body"></div>
        </div>
      </aside>
      <div class="rl-topbar">
        <div class="rl-topbar-left">
          <span>RiskLens</span><span>/</span><strong>Step ${stepIdx + 1}: ${escapeHtml(currentLabel)}</strong>
        </div>
        <div class="rl-topbar-chips">
          <button type="button" class="rl-theme-btn" id="rl-theme-btn" title="Switch Carbon &amp; Emerald / Warm Stone &amp; Forest">
            <span id="rl-theme-label">${(localStorage.getItem("rl-theme") || "light") === "light" ? "Carbon Dark" : "Warm Stone"}</span>
          </button>
          <span class="rl-chip"><span class="dot"></span>Offline Ready</span>
          <span class="rl-chip">NSE Saved Data</span>
        </div>
      </div>
      ${gateMsg ? `<div id="gate-banner-wrap"><div class="banner warn" id="gate-banner">${escapeHtml(gateMsg)}</div></div>` : ""}`;
    const tb = document.getElementById("rl-theme-btn");
    if (tb) {
      tb.addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        localStorage.setItem("rl-theme", next);
        applySavedTheme();
      });
    }
    refreshStepper(activeFile);
  }
  const foot = document.getElementById("shell-foot");
  if (foot) {
    foot.innerHTML = `
      <footer class="disclaimer">
        Analysis tool only — not a SEBI-registered Investment Adviser or Research Analyst. RiskLens does not give buy/sell recommendations; third-party analyst consensus is for reference only. Final decisions rest solely with the portfolio manager / investor. Past performance does not predict future returns.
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
    grid += `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="#27272A" stroke-width="1"/>`;
    grid += `<text x="${P.l - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#A1A1AA">${val === 0 ? "0%" : "-" + val.toFixed(0) + "%"}</text>`;
  }

  const xLabels = [0, Math.floor((n - 1) / 2), n - 1].map((idx) =>
    `<text x="${x(idx)}" y="${H - 10}" text-anchor="${idx === 0 ? "start" : idx === n - 1 ? "end" : "middle"}" font-size="11" fill="#A1A1AA">${escapeHtml(dates[idx])}</text>`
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

  const chartId = registerChart({
    type: "timeseries",
    W, H, P, iw, dates,
    series: valid,
    yFn: y,
    fmt: (v) => (v === 0 ? "0%" : `−${Number(v).toFixed(2)}%`),
    note: "Peak-to-trough drawdown",
  });
  const snapDots = valid.map((s) =>
    `<circle class="rl-snap-dot" r="5" fill="${s.color}" stroke="#09090B" stroke-width="1.8" visibility="hidden"/>`
  ).join("");

  return `
    <div style="margin-bottom:8px;">${legend}</div>
    <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" data-chart-id="${chartId}" role="img" aria-label="March 2020 drawdown chart">
        ${grid}${paths}${xLabels}
        <line class="rl-crosshair" y1="${P.t}" y2="${P.t + ih}" stroke="#A1A1AA" stroke-width="1" stroke-dasharray="3,3" visibility="hidden"/>
        ${snapDots}
        <rect x="${P.l}" y="${P.t}" width="${iw}" height="${ih}" fill="transparent" style="cursor:crosshair;"/>
      </svg>
    </div>`;
}

function renderAssetDonutSVG(assetMix, targetEquity) {
  const palette = {
    equity: "#1d4ed8",
    debt: "#16a34a",
    gold: "#CA8A04",
    cash: "#71717A",
  };
  const items = ["equity", "debt", "gold", "cash"]
    .map((k) => ({ key: k, pct: Number(assetMix?.[k]?.pct || 0), val: Number(assetMix?.[k]?.value || 0), color: palette[k] }));
  const totalPct = items.reduce((s, x) => s + x.pct, 0) || 1;
  const r = 52, c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = items.filter((x) => x.pct > 0).map((x) => {
    const len = (x.pct / totalPct) * c;
    const tip = `${x.key.toUpperCase()}\nShare||${x.pct.toFixed(1)}%\nValue||${fmtINR(x.val)}`;
    const el = `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${x.color}" stroke-width="20" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 70 70)" data-tip="${escapeHtml(tip)}" />`;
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
        <circle cx="70" cy="70" r="${r}" fill="none" stroke="#27272A" stroke-width="20"/>
        ${arcs}
        <text x="70" y="67" text-anchor="middle" font-size="11" fill="#A1A1AA">Target eq</text>
        <text x="70" y="84" text-anchor="middle" font-size="15" font-weight="700" fill="#FAFAFA">${escapeHtml(targetEquity)}%</text>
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
    grid += `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="#27272A" stroke-width="1"/>`;
    grid += `<text x="${P.l - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#A1A1AA">${rv.toFixed(0)}%</text>`;
    const xv = minX + ((maxX - minX) / 4) * i;
    const xx = x(xv);
    grid += `<text x="${xx}" y="${H - 18}" text-anchor="middle" font-size="11" fill="#A1A1AA">${xv.toFixed(0)}%</text>`;
  }

  const curveD = frontier.curve.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.vol).toFixed(1)},${y(p.ret).toFixed(1)}`).join(" ");
  const dots = (frontier.markers || []).map((m) => {
    const tip = `${m.label}\nVolatility||${m.vol}%\nHistorical Return||${m.ret}%\n~In-sample only, not a forecast`;
    return `<g>
      <circle cx="${x(m.vol).toFixed(1)}" cy="${y(m.ret).toFixed(1)}" r="7" fill="${m.color}" stroke="#09090B" stroke-width="1.8" data-tip="${escapeHtml(tip)}"/>
      <text x="${(x(m.vol) + 10).toFixed(1)}" y="${(y(m.ret) + 4).toFixed(1)}" font-size="11" font-weight="600" fill="${m.color}">${escapeHtml(m.label)} (${m.vol}%, ${m.ret}%)</text>
    </g>`;
  }).join("");

  const fPoints = [
    ...frontier.curve.map((p) => ({
      cx: x(p.vol), cy: y(p.ret), vol: p.vol, ret: p.ret,
      label: "Efficient frontier point", color: "#10B981",
    })),
    ...(frontier.markers || []).map((m) => ({
      cx: x(m.vol), cy: y(m.ret), vol: m.vol, ret: m.ret,
      label: m.label, color: m.color,
    })),
  ];
  const chartId = registerChart({ type: "frontier", W, H, P, iw, points: fPoints });

  return `
    <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" data-chart-id="${chartId}" role="img" aria-label="Historical efficient frontier chart">
        ${grid}
        <path d="${curveD}" fill="none" stroke="#10B981" stroke-width="2.6"/>
        ${dots}
        <circle class="rl-snap-dot" r="7.5" fill="#10B981" stroke="#ffffff" stroke-width="2" visibility="hidden"/>
        <text x="${P.l + iw / 2}" y="${H - 2}" text-anchor="middle" font-size="11" fill="#A1A1AA">Annualized Volatility (%)</text>
        <text x="14" y="${P.t + ih / 2}" text-anchor="middle" font-size="11" fill="#A1A1AA" transform="rotate(-90 14 ${P.t + ih / 2})">Annualized Return (%)</text>
        <rect x="${P.l}" y="${P.t}" width="${iw}" height="${ih}" fill="transparent" style="cursor:crosshair;"/>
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
    grid += `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="#27272A" stroke-width="1"/>`;
    grid += `<text x="${P.l - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#A1A1AA">₹${val.toFixed(0)}</text>`;
  }
  const xLabels = [0, Math.floor((n - 1) / 2), n - 1].map((idx) =>
    `<text x="${x(idx)}" y="${H - 10}" text-anchor="${idx === 0 ? "start" : idx === n - 1 ? "end" : "middle"}" font-size="11" fill="#A1A1AA">${escapeHtml(dates[idx])}</text>`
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

  const chartId = registerChart({
    type: "timeseries",
    W, H, P, iw, dates,
    series: valid,
    yFn: y,
    fmt: (v) => `₹${Number(v).toFixed(2)}`,
    note: "Out-of-sample ₹100 index",
  });
  const snapDots = valid.map((s) =>
    `<circle class="rl-snap-dot" r="5" fill="${s.color}" stroke="#09090B" stroke-width="1.8" visibility="hidden"/>`
  ).join("");

  return `
    <div style="margin-bottom:8px;">${legend}</div>
    <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" data-chart-id="${chartId}" role="img" aria-label="Walk-forward backtest growth of 100 chart">
        ${grid}${paths}${xLabels}
        <line class="rl-crosshair" y1="${P.t}" y2="${P.t + ih}" stroke="#A1A1AA" stroke-width="1" stroke-dasharray="3,3" visibility="hidden"/>
        ${snapDots}
        <rect x="${P.l}" y="${P.t}" width="${iw}" height="${ih}" fill="transparent" style="cursor:crosshair;"/>
      </svg>
    </div>`;
}


// ---------- Original dark-quant SVG chart renderers (100% offline) ----------

function renderRadarSVG(subscores, weightsUsed = {}, headlineScore = null) {
  const axes = ["Risk fit", "Concentration", "Correlation", "Sector", "Crash fit"];
  const cx = 165, cy = 150, R = 96;
  const pt = (i, frac) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    return [cx + R * frac * Math.cos(a), cy + R * frac * Math.sin(a)];
  };

  // Combined hover tooltip showing ALL 5 sub-scores when hovering inside the pentagon
  const headText = headlineScore === null || headlineScore === undefined
    ? "Portfolio Health Radar"
    : `Portfolio Health Radar (${headlineScore}/100)`;
  const allTipLines = [headText];
  for (const name of axes) {
    const val = subscores?.[name];
    const w = weightsUsed?.[name];
    const wStr = w !== undefined ? ` (${w}% wt)` : "";
    allTipLines.push(`${name}${wStr}||${val === undefined ? "n/a" : val + "/100"}`);
  }
  allTipLines.push("~Hover any dot for single-metric detail");
  const allTip = allTipLines.join("\n");

  let grid = "";
  for (const level of [0.25, 0.5, 0.75, 1.0]) {
    const poly = axes.map((_, i) => pt(i, level).map((v) => v.toFixed(1)).join(",")).join(" ");
    grid += `<polygon points="${poly}" fill="none" stroke="#27272A" stroke-width="1"/>`;
  }
  const outerPoly = axes.map((_, i) => pt(i, 1).map((v) => v.toFixed(1)).join(",")).join(" ");

  const spokes = axes.map((name, i) => {
    const [x2, y2] = pt(i, 1);
    const [lx, ly] = pt(i, 1.24);
    const val = subscores?.[name];
    const display = val === undefined ? "n/a" : `${val}`;
    return `
      <line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#27272A" stroke-width="1"/>
      <text x="${lx.toFixed(1)}" y="${(ly - 2).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="#D4D4D8">${escapeHtml(name)}</text>
      <text x="${lx.toFixed(1)}" y="${(ly + 11).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="${val === undefined ? "#71717A" : val >= 75 ? "#34d399" : val >= 45 ? "#EAB308" : "#fb7185"}">${display}</text>`;
  }).join("");

  const dataPts = axes.map((name, i) => {
    const v = subscores?.[name];
    const frac = v === undefined ? 0 : Math.max(0.04, Math.min(1, Number(v) / 100));
    return pt(i, frac);
  });
  const polyStr = dataPts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");
  const dots = dataPts.map((p, i) => {
    const name = axes[i];
    const val = subscores?.[name];
    const w = weightsUsed?.[name];
    const dotTip = `${name}\nScore||${val === undefined ? "not applicable" : val + "/100"}${w !== undefined ? `\nWeight||${w}%` : ""}\n~Move cursor inside pentagon for all 5`;
    return `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="6" fill="#10B981" stroke="#09090B" stroke-width="1.8" data-tip="${escapeHtml(dotTip)}"/>`;
  }).join("");

  return `
    <svg viewBox="0 0 330 295" style="width:100%;max-width:340px;display:block;margin:0 auto;" role="img" aria-label="Five-axis portfolio health radar">
      <polygon points="${outerPoly}" fill="transparent" data-tip="${escapeHtml(allTip)}"/>
      ${grid}${spokes}
      <polygon class="radar-pentagon" points="${polyStr}" fill="rgba(16, 185, 129,0.24)" stroke="#10B981" stroke-width="2.4" stroke-linejoin="round" data-tip="${escapeHtml(allTip)}"/>
      ${dots}
    </svg>`;
}

function renderHistorySVG(history, rangeKey = "ALL", showBench = true) {
  if (!history || !history.available || !history.dates || history.dates.length < 2) {
    return `<p class="muted">${escapeHtml(history?.reason || "Historical backcast unavailable.")}</p>`;
  }
  const counts = { "3M": 4, "6M": 7, "1Y": 13, "2Y": 25, "ALL": history.dates.length };
  const take = Math.min(history.dates.length, counts[rangeKey] || history.dates.length);
  const start = history.dates.length - take;
  const dates = history.dates.slice(start);
  const port = history.portfolio.slice(start);
  const bench = history.benchmark.slice(start);

  const vals = showBench ? [...port, ...bench] : port;
  const minY = Math.floor(Math.min(...vals) * 0.96);
  const maxY = Math.ceil(Math.max(...vals) * 1.03);
  const W = 740, H = 240, P = { t: 18, r: 22, b: 32, l: 68 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const n = dates.length;
  const x = (i) => P.l + (i / (n - 1)) * iw;
  const y = (v) => P.t + ih - ((v - minY) / (maxY - minY || 1)) * ih;

  let grid = "";
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) / 4) * i;
    const yy = y(val);
    grid += `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="#27272A" stroke-width="1"/>`;
    grid += `<text x="${P.l - 8}" y="${yy + 4}" text-anchor="end" font-size="10.5" fill="#A1A1AA">${fmtINR(val)}</text>`;
  }

  const lineP = port.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const areaP = `${lineP} L${x(n - 1).toFixed(1)},${(P.t + ih).toFixed(1)} L${x(0).toFixed(1)},${(P.t + ih).toFixed(1)} Z`;
  const lineB = bench.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const xLabels = [0, Math.floor((n - 1) / 2), n - 1].map((idx) =>
    `<text x="${x(idx)}" y="${H - 9}" text-anchor="${idx === 0 ? "start" : idx === n - 1 ? "end" : "middle"}" font-size="10.5" fill="#A1A1AA">${escapeHtml(dates[idx].slice(0, 7))}</text>`
  ).join("");

  const pChg = ((port[port.length - 1] / port[0] - 1) * 100).toFixed(1);
  const bChg = ((bench[bench.length - 1] / bench[0] - 1) * 100).toFixed(1);

  const histSeries = [
    { label: "Your mix", values: port, color: "#10B981" },
    ...(showBench ? [{ label: "Nifty 50 ETF proxy", values: bench, color: "#EAB308" }] : []),
  ];
  const chartId = registerChart({
    type: "timeseries",
    W, H, P, iw, dates,
    series: histSeries,
    yFn: y,
    fmt: (v) => fmtINR(v),
    note: "Backcast of current mix",
  });
  const snapDots = histSeries.map((s) =>
    `<circle class="rl-snap-dot" r="5" fill="${s.color}" stroke="#09090B" stroke-width="1.8" visibility="hidden"/>`
  ).join("");

  return `
    <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:0.84rem;margin-bottom:8px;">
      <span><span style="display:inline-block;width:12px;height:3px;background:#10B981;vertical-align:middle;margin-right:6px;"></span>Your mix (${Number(pChg) >= 0 ? "+" : ""}${pChg}%)</span>
      ${showBench ? `<span><span style="display:inline-block;width:12px;height:3px;background:#EAB308;vertical-align:middle;margin-right:6px;"></span>Nifty 50 ETF proxy (${Number(bChg) >= 0 ? "+" : ""}${bChg}%)</span>` : ""}
    </div>
    <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" data-chart-id="${chartId}" role="img" aria-label="Portfolio historical backcast chart">
        <defs>
          <linearGradient id="rlArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#10B981" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="#10B981" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        ${grid}
        <path d="${areaP}" fill="url(#rlArea)"/>
        <path d="${lineP}" fill="none" stroke="#10B981" stroke-width="2.5"/>
        ${showBench ? `<path d="${lineB}" fill="none" stroke="#EAB308" stroke-width="1.8" stroke-dasharray="4,3"/>` : ""}
        ${xLabels}
        <line class="rl-crosshair" y1="${P.t}" y2="${P.t + ih}" stroke="#A1A1AA" stroke-width="1" stroke-dasharray="3,3" visibility="hidden"/>
        ${snapDots}
        <rect x="${P.l}" y="${P.t}" width="${iw}" height="${ih}" fill="transparent" style="cursor:crosshair;"/>
      </svg>
    </div>`;
}

function renderSankeySVG(flow) {
  if (!flow || !flow.available || !flow.sectors || !flow.holdings) {
    return `<p class="muted">${escapeHtml(flow?.reason || "Diversification flow unavailable.")}</p>`;
  }
  const palette = ["#10B981", "#EAB308", "#a78bfa", "#34d399", "#EAB308", "#fb7185", "#60a5fa", "#EAB308"];
  const W = 780, H = 310;
  const colX = [18, 285, 560];
  const nodeW = 14;
  const topPad = 24, availH = H - 48, gap = 7;

  // Column 2: Sectors
  const secTotal = flow.sectors.reduce((s, x) => s + x.pct, 0) || 100;
  const secAvail = availH - gap * Math.max(0, flow.sectors.length - 1);
  let sy = topPad;
  const secMap = {};
  const secNodes = flow.sectors.map((sec, i) => {
    const h = Math.max(10, (sec.pct / secTotal) * secAvail);
    const node = { ...sec, y: sy, h, color: palette[i % palette.length], outY: sy };
    secMap[sec.name] = node;
    sy += h + gap;
    return node;
  });

  // Column 3: Holdings
  const hTotal = flow.holdings.reduce((s, x) => s + x.pct, 0) || 100;
  const hAvail = availH - gap * Math.max(0, flow.holdings.length - 1);
  let hy = topPad;
  const hNodes = flow.holdings.map((it) => {
    const h = Math.max(9, (it.pct / hTotal) * hAvail);
    const color = secMap[it.sector]?.color || "#71717A";
    const node = { ...it, y: hy, h, color };
    hy += h + gap;
    return node;
  });

  // Column 1: Root Portfolio Equity
  const rootH = availH;
  let rootOut = topPad;

  const leftRibbons = secNodes.map((sec) => {
    const rh = (sec.pct / secTotal) * rootH;
    const y0 = rootOut + rh / 2;
    const y1 = sec.y + sec.h / 2;
    rootOut += rh;
    const tip = `Equity → ${sec.name}\nExposure||${sec.pct}%`;
    return `<path d="M${colX[0] + nodeW},${y0.toFixed(1)} C${colX[0] + 140},${y0.toFixed(1)} ${colX[1] - 120},${y1.toFixed(1)} ${colX[1]},${y1.toFixed(1)}" fill="none" stroke="${sec.color}" stroke-opacity="0.38" stroke-width="${Math.max(2, rh).toFixed(1)}" data-tip="${escapeHtml(tip)}"/>`;
  }).join("");

  const rightRibbons = hNodes.map((hn) => {
    const sec = secMap[hn.sector];
    const rh = Math.max(2, (hn.pct / (sec?.pct || 1)) * (sec?.h || 10));
    const y0 = (sec?.outY ?? topPad) + rh / 2;
    if (sec) sec.outY += rh;
    const y1 = hn.y + hn.h / 2;
    const tip = `${hn.sector} → ${hn.symbol}\nLook-through||${hn.pct}%`;
    return `<path d="M${colX[1] + nodeW},${y0.toFixed(1)} C${colX[1] + 130},${y0.toFixed(1)} ${colX[2] - 120},${y1.toFixed(1)} ${colX[2]},${y1.toFixed(1)}" fill="none" stroke="${hn.color}" stroke-opacity="0.38" stroke-width="${Math.max(2, Math.min(rh, hn.h)).toFixed(1)}" data-tip="${escapeHtml(tip)}"/>`;
  }).join("");

  const secRects = secNodes.map((s) =>
    `<rect x="${colX[1]}" y="${s.y.toFixed(1)}" width="${nodeW}" height="${s.h.toFixed(1)}" rx="3" fill="${s.color}"/>
     <text x="${colX[1] + nodeW + 7}" y="${(s.y + s.h / 2 + 4).toFixed(1)}" font-size="11" fill="#E4E4E7" font-weight="600">${escapeHtml(s.name)} (${s.pct}%)</text>`
  ).join("");

  const hRects = hNodes.map((hn) =>
    `<rect x="${colX[2]}" y="${hn.y.toFixed(1)}" width="${nodeW}" height="${hn.h.toFixed(1)}" rx="3" fill="${hn.color}"/>
     <text x="${colX[2] + nodeW + 7}" y="${(hn.y + hn.h / 2 + 4).toFixed(1)}" font-size="10.8" fill="#D4D4D8">${escapeHtml(hn.symbol.replace(".NS", ""))} (${hn.pct}%)</text>`
  ).join("");

  return `
    <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Diversification flow from equity to sectors to stocks">
        <text x="${colX[0]}" y="14" font-size="10" fill="#A1A1AA" font-weight="700">EQUITY (100%)</text>
        <text x="${colX[1]}" y="14" font-size="10" fill="#A1A1AA" font-weight="700">SECTORS</text>
        <text x="${colX[2]}" y="14" font-size="10" fill="#A1A1AA" font-weight="700">TOP LOOK-THROUGH</text>
        ${leftRibbons}${rightRibbons}
        <rect x="${colX[0]}" y="${topPad}" width="${nodeW}" height="${rootH}" rx="4" fill="#10B981"/>
        ${secRects}${hRects}
      </svg>
    </div>`;
}

function _corrBg(v) {
  if (v >= 0.65) return { bg: "rgba(244, 63, 94, 0.72)", fg: "#fff" };
  if (v >= 0.40) return { bg: "rgba(234, 179, 8, 0.58)", fg: "#fff" };
  if (v >= 0.20) return { bg: "rgba(234, 179, 8, 0.30)", fg: "#E4E4E7" };
  if (v >= 0.0) return { bg: "rgba(16, 185, 129, 0.34)", fg: "#E4E4E7" };
  return { bg: "rgba(16, 185, 129, 0.55)", fg: "#ecfdf5" };
}

function renderCorrMatrixHTML(corr) {
  if (!corr || !corr.available) {
    return `<p class="muted">${escapeHtml(corr?.reason || "Correlation matrix unavailable.")}</p>`;
  }
  const syms = corr.symbols.map((s) => s.replace(".NS", ""));
  const header = `<tr><th></th>${syms.map((s) => `<th>${escapeHtml(s)}</th>`).join("")}</tr>`;
  const rows = corr.matrix.map((row, i) => `
    <tr>
      <th>${escapeHtml(syms[i])}</th>
      ${row.map((val, j) => {
        if (i === j) return `<td class="corr-cell" style="background:#27272A;color:#71717A;">1.00</td>`;
        const c = _corrBg(val);
        const msg = val >= 0.5 ? "move closely together" : val >= 0.2 ? "move loosely together" : "good diversifiers";
        const tip = `${syms[i]} ↔ ${syms[j]}\nCorrelation||${val.toFixed(2)}\n~${msg}`;
        return `<td class="corr-cell" style="background:${c.bg};color:${c.fg};" data-tip="${escapeHtml(tip)}" data-pair="${escapeHtml(syms[i])} ↔ ${escapeHtml(syms[j])}: ${val.toFixed(2)} (${msg})">${val.toFixed(2)}</td>`;
      }).join("")}
    </tr>`).join("");

  const pairBars = (list, tone, label) => list.map((p) => {
    const tip = `${p.a.replace(".NS", "")} ↔ ${p.b.replace(".NS", "")}\nCorrelation||${p.corr.toFixed(2)}\n~${label}`;
    return `
    <div class="bar-row" data-tip="${escapeHtml(tip)}">
      <div class="bar-head"><span>${escapeHtml(p.a.replace(".NS", ""))} ↔ ${escapeHtml(p.b.replace(".NS", ""))}</span><strong>${p.corr.toFixed(2)}</strong></div>
      <div class="bar-track"><div class="bar-fill ${tone}" style="width:${Math.max(4, Math.min(100, Math.abs(p.corr) * 100))}%;"></div></div>
    </div>`;
  }).join("");

  return `
    <div class="split-2" style="margin-bottom:14px;">
      <div>
        <h3 style="margin-top:0;">Move together (overlap risk)</h3>
        ${pairBars(corr.moves_together, "bad", "Higher correlation = less diversification")}
      </div>
      <div>
        <h3 style="margin-top:0;">Move least together (diversifiers)</h3>
        ${pairBars(corr.moves_least, "good", "Lower correlation = better diversification")}
      </div>
    </div>
    <p id="corr-readout" class="muted" style="font-size:0.84rem;margin:4px 0 8px;">Hover any cell to inspect pairwise correlation (${corr.months} common months, Ledoit-Wolf shrinkage).</p>
    <div class="corr-wrap"><table class="corr-table"><thead>${header}</thead><tbody>${rows}</tbody></table></div>`;
}


function renderScoreRingSVG(score, label = "Health Score", size = 132) {
  const valid = score !== null && score !== undefined && !Number.isNaN(Number(score));
  const val = valid ? Math.max(0, Math.min(100, Number(score))) : 0;
  const r = 46;
  const c = 2 * Math.PI * r;
  const dash = (val / 100) * c;
  const color = !valid ? "#71717A" : val >= 75 ? "#34d399" : val >= 45 ? "#EAB308" : "#fb7185";
  const tip = `${label}\nScore||${valid ? val + " / 100" : "not applicable"}\n~Weighted sum of active sub-scores`;
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 120 120" data-tip="${escapeHtml(tip)}" role="img" aria-label="${escapeHtml(label)} gauge">
      <circle cx="60" cy="60" r="${r}" fill="none" stroke="#27272A" stroke-width="11"/>
      ${valid ? `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${(c - dash).toFixed(1)}" transform="rotate(-90 60 60)"/>` : ""}
      <text x="60" y="58" text-anchor="middle" font-size="25" font-weight="800" fill="${color}">${valid ? val : "n/a"}</text>
      <text x="60" y="75" text-anchor="middle" font-size="9.5" font-weight="600" fill="#A1A1AA">${valid ? "OUT OF 100" : "NO EQUITY"}</text>
    </svg>`;
}

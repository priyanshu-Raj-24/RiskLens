(async () => {
  if (!initShell("fix.html")) return;
  const out = document.getElementById("result");
  const nextBtn = document.getElementById("next-btn");
  const explainEl = document.getElementById("explain");
  const badgeEl = document.getElementById("explain-badge");
  const consensusWrap = document.getElementById("consensus-wrap");
  const consensusBadge = document.getElementById("consensus-badge");
  const portfolio = loadJSON("portfolio");
  const profile = loadJSON("profile");
  const cash = Number(sessionStorage.getItem("cash") || 0);

  const payload = { holdings: portfolio.holdings, profile, cash };
  let latestConsensus = null;
  let latestFix = null;

  function consensusTone(label) {
    const k = String(label || "").toLowerCase();
    if (k.includes("strong buy") || k === "buy") return "good";
    if (k.includes("hold") || k.includes("mixed")) return "warn";
    if (k.includes("sell") || k.includes("underperform")) return "bad";
    return "info";
  }

  function renderConsensus(c) {
    latestConsensus = c;
    if (!consensusWrap || !consensusBadge) return;

    const modeBadge = {
      live: ["good", "LIVE • External Analysts"],
      snapshot: ["info", "Reference Snapshot"],
      offline: ["warn", "Offline — No Live Feed"],
      none: ["info", "No Covered Stocks"],
    }[c.feed_mode] || ["info", "Reference"];
    consensusBadge.className = `badge ${modeBadge[0]}`;
    consensusBadge.textContent = modeBadge[1];

    const rows = c.rows || [];
    if (!rows.length) {
      consensusWrap.innerHTML = `<p class="muted">No equity symbols found in your portfolio to query for external analyst coverage.</p>`;
      return;
    }

    const bodyHtml = rows.map((r) => {
      const symShort = r.symbol.replace(".NS", "");
      const linksHtml = r.links
        ? `<a href="${escapeHtml(r.links.screener)}" target="_blank" rel="noopener noreferrer" style="font-size:0.74rem;margin-right:8px;">Screener ↗</a><a href="${escapeHtml(r.links.tradingview)}" target="_blank" rel="noopener noreferrer" style="font-size:0.74rem;">TradingView ↗</a>`
        : "—";

      let distHtml = `<span class="muted" style="font-size:0.78rem;">${escapeHtml(r.source || "No coverage")}</span>`;
      const tot = (r.buy || 0) + (r.hold || 0) + (r.sell || 0);
      if (tot > 0) {
        const bp = ((r.buy / tot) * 100).toFixed(1);
        const hp = ((r.hold / tot) * 100).toFixed(1);
        const sp = ((r.sell / tot) * 100).toFixed(1);
        distHtml = `
          <div style="display:flex;height:8px;border-radius:999px;overflow:hidden;background:#1a2742;min-width:120px;margin-bottom:4px;">
            <div style="width:${bp}%;background:#34d399;" title="Buy: ${r.buy}"></div>
            <div style="width:${hp}%;background:#fbbf24;" title="Hold: ${r.hold}"></div>
            <div style="width:${sp}%;background:#fb7185;" title="Sell: ${r.sell}"></div>
          </div>
          <div class="muted" style="font-size:0.72rem;font-variant-numeric:tabular-nums;">Buy ${r.buy} · Hold ${r.hold} · Sell ${r.sell}</div>`;
      } else if (r.status === "live" && r.analysts > 0) {
        distHtml = `<span class="muted" style="font-size:0.76rem;">${r.analysts} analyst(s) covering</span>`;
      }

      const targetHtml = r.target_mean
        ? `<div><strong>${fmtINR(r.target_mean)}</strong>${r.upside_pct !== null && r.upside_pct !== undefined ? ` <span class="${r.upside_pct >= 0 ? "pos" : "neg"}" style="font-size:0.76rem;">(${r.upside_pct >= 0 ? "+" : ""}${r.upside_pct}%)</span>` : ""}</div>
           <div class="muted" style="font-size:0.71rem;font-variant-numeric:tabular-nums;">Range: ${r.target_low ? fmtINR(r.target_low) : "—"} – ${r.target_high ? fmtINR(r.target_high) : "—"}</div>`
        : `<span class="muted">—</span>`;

      return `
        <tr>
          <td><strong>${escapeHtml(symShort)}</strong></td>
          <td><span class="badge ${consensusTone(r.consensus)}">${escapeHtml(r.consensus)}</span></td>
          <td class="num">${r.analysts || "—"}</td>
          <td>${distHtml}</td>
          <td class="num">${targetHtml}</td>
          <td>${linksHtml}</td>
        </tr>`;
    }).join("");

    const offlineNotice = c.feed_mode === "offline"
      ? `<div class="banner warn" style="margin-bottom:12px;">Live external analyst consensus could not be reached right now (offline or blocked network). Use the direct Screener / TradingView links below to check current third-party analyst reports. No ratings are fabricated.</div>`
      : "";

    consensusWrap.innerHTML = `
      ${offlineNotice}
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Stock / ETF</th>
              <th>Analyst Consensus</th>
              <th class="num">Analysts</th>
              <th>Rating Breakdown</th>
              <th class="num">Mean Target (vs CMP)</th>
              <th>External Research</th>
            </tr>
          </thead>
          <tbody>${bodyHtml}</tbody>
        </table>
      </div>
      <p class="meta-foot" style="margin-top:12px;">
        Source: ${escapeHtml(c.source)}${c.as_of ? ` · As of ${escapeHtml(c.as_of)}` : ""}. ${escapeHtml(c.disclaimer)}
      </p>`;
  }

  try {
    const d = await apiFetch("/api/fix", payload);
    latestFix = d;
    sessionStorage.setItem("fixDone", "1");
    nextBtn.classList.remove("disabled");
    refreshStepper("fix.html");

    const noteBanner = d.note ? `<div class="banner warn">${escapeHtml(d.note)}</div>` : "";
    const relaxedBanner = d.relaxed && d.relaxed.length
      ? `<div class="banner info"><strong>Model constraint limits adjusted (math feasibility):</strong> ${escapeHtml(d.relaxed.join(" · "))}</div>`
      : "";
    const toleranceBanner = d.after_exceeds_warning
      ? `<div class="banner warn">${escapeHtml(d.after_exceeds_warning)}</div>`
      : "";

    let step3Banner = "";
    if (d.score_improved === false) {
      const fell = d.fell_subscores && d.fell_subscores.length
        ? d.fell_subscores.map((f) => `${f.name} (${f.before} → ${f.after})`).join(", ")
        : "none";
      step3Banner = `<div class="banner warn"><strong>Model check:</strong> Health score under the min-var model did not exceed current score (${d.before.score} → ${d.after.score}). Sub-scores lower: ${escapeHtml(fell)}.</div>`;
    } else if (d.no_equity_comparison) {
      step3Banner = `<div class="banner info">One side holds no equity, so Risk fit and Crash fit are compared directly instead of a headline score.</div>`;
    }

    const assetCards = ["equity", "debt", "gold", "cash"].map((k) => {
      const v = d.asset_trades[k] || 0;
      const cls = v > 0 ? "pos" : v < 0 ? "neg" : "muted";
      const status = v > 0 ? "Below model mix" : v < 0 ? "Above model mix" : "Aligned with model";
      return `
        <div class="kpi">
          <div class="label">${k}</div>
          <div class="value ${cls}" style="font-size:1.3rem;">${fmtINR(v, true)}</div>
          <div class="sub">${status}</div>
        </div>`;
    }).join("");

    const tradeEntries = Object.entries(d.trades || {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    const varianceTable = tradeEntries.length
      ? `<table>
          <thead><tr><th>Holding / Asset</th><th>vs. Min-Var Model</th><th class="num">Gap (₹)</th></tr></thead>
          <tbody>
            ${tradeEntries.map(([name, v]) => `
              <tr>
                <td>${escapeHtml(name)}</td>
                <td><span class="badge ${v > 0 ? "info" : "warn"}">${v > 0 ? "Under-weight" : "Over-weight"}</span></td>
                <td class="num ${v > 0 ? "pos" : "neg"}">${fmtINR(v, true)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
        <p class="muted" style="font-size:0.74rem;margin:10px 0 0;">Statistical gap vs. theoretical minimum-variance benchmark only — not a buy/sell order.</p>`
      : `<p class="muted">Current allocation closely matches the mathematical min-variance model.</p>`;

    const eqWeights = Object.entries(d.after_equity_weights || {});
    const weightsHtml = eqWeights.length
      ? eqWeights.map(([sym, pct]) => {
          const tip = `${sym}\nModel weight||${pct}% of equity\n~Min-variance benchmark (reference only)`;
          return `
          <div class="bar-row" data-tip="${escapeHtml(tip)}">
            <div class="bar-head"><span><strong>${escapeHtml(sym)}</strong></span><span>${pct}% of equity</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, pct)}%;"></div></div>
          </div>`;
        }).join("")
      : `<p class="muted">No equity allocation in the model benchmark (target equity is 0%).</p>`;

    const exportBtn = document.getElementById("export-csv");
    if (exportBtn) {
      exportBtn.disabled = false;
      exportBtn.onclick = () => downloadAnalysisCSV(latestFix, profile, latestConsensus);
    }

    const scoreCompareHtml = d.no_equity_comparison
      ? `<div class="banner info" style="margin:0;">Risk fit: <strong>${d.before.subscores["Risk fit"]} → ${d.after.subscores["Risk fit"]}</strong> · Crash fit: <strong>${d.before.subscores["Crash fit"] ?? "n/a"} → ${d.after.subscores["Crash fit"] ?? "n/a"}</strong></div>`
      : `<div class="score-compare">
           <div style="text-align:center;">${renderScoreRingSVG(d.before.score, "Current Score", 104)}<div class="muted" style="font-size:0.75rem;margin-top:2px;">Current</div></div>
           <div class="score-arrow">→</div>
           <div style="text-align:center;">${renderScoreRingSVG(d.after.score, "Min-Var Model Score", 104)}<div class="muted" style="font-size:0.75rem;margin-top:2px;">Min-Var Model</div></div>
         </div>`;

    out.innerHTML = `
      ${noteBanner}
      ${relaxedBanner}
      ${step3Banner}
      ${toleranceBanner}

      <div class="bento-hero" style="margin-bottom:16px;">
        <div class="card" style="margin:0;display:flex;flex-direction:column;justify-content:center;align-items:center;">
          <div class="label" style="font-size:0.7rem;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:var(--muted);margin-bottom:8px;">Health Score Comparison</div>
          ${scoreCompareHtml}
        </div>
        <div class="card" style="margin:0;">
          <h2>Asset-Class Variance vs. Model</h2>
          <div class="grid">${assetCards}</div>
          <div class="rl-snap-row" style="margin-top:14px;font-size:0.86rem;">
            <span>March 2020 historical crash replay</span>
            <strong>${fmtPct(d.before.fall, "not enough data")} → ${fmtPct(d.after.fall, "not enough data")}</strong>
          </div>
        </div>
      </div>

      <div class="bento-2">
        <div class="card">
          <h2>Variance vs. Min-Variance Model</h2>
          ${varianceTable}
        </div>
        <div class="card">
          <h2>Min-Variance Model Weights (Reference Only)</h2>
          ${weightsHtml}
        </div>
      </div>

      <p class="meta-foot">
        Source: ${escapeHtml(d.data_source)} adjusted prices as of ${escapeHtml(d.as_of)} · ETF constituents as of ${escapeHtml(d.etf_as_of)}.
      </p>`;
  } catch (err) {
    invalidateFrom("fix");
    nextBtn.classList.add("disabled");
    refreshStepper("fix.html");
    const exportBtn = document.getElementById("export-csv");
    if (exportBtn) exportBtn.disabled = true;
    out.innerHTML = `<div class="banner bad">${escapeHtml(err.message)}</div>`;
  }

  // Load external third-party analyst consensus in parallel with plain-word risk summary
  apiFetch("/api/consensus", payload)
    .then(renderConsensus)
    .catch((err) => {
      if (consensusBadge) {
        consensusBadge.className = "badge warn";
        consensusBadge.textContent = "Unavailable";
      }
      if (consensusWrap) {
        consensusWrap.innerHTML = `<div class="banner warn">External analyst consensus feed unavailable: ${escapeHtml(err.message)}</div>`;
      }
    });

  try {
    const exp = await apiFetch("/api/explain", payload);
    explainEl.textContent = exp.text;
    badgeEl.textContent = exp.source;
    badgeEl.className = `badge ${exp.source.startsWith("AI") ? "good" : "info"}`;
  } catch (err) {
    explainEl.textContent = err.message;
  }
})();

function _csvCell(v) {
  if (typeof v === "number" && Number.isFinite(v)) {
    return String(v);
  }
  const s = String(v ?? "");
  const isNum = /^-?\d+(?:\.\d+)?$/.test(s);
  const safe = !isNum && /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

function downloadAnalysisCSV(d, profile, consensus) {
  const lines = [
    ["Section", "Name", "Status / Consensus", "Value (INR)", "Model Weight / Target (%)", "Notes"].map(_csvCell).join(","),
  ];
  for (const k of ["equity", "debt", "gold", "cash"]) {
    const v = d.asset_trades?.[k] || 0;
    const status = v > 0 ? "Below model mix" : v < 0 ? "Above model mix" : "Aligned";
    lines.push(["Asset variance", k, status, v, k === "equity" ? profile.target_equity : "", "Analytical delta only"].map(_csvCell).join(","));
  }
  for (const [name, v] of Object.entries(d.trades || {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))) {
    lines.push(["Holding variance", name, v > 0 ? "Under-weight vs model" : "Over-weight vs model", v, "", "Not a buy/sell recommendation"].map(_csvCell).join(","));
  }
  for (const [sym, pct] of Object.entries(d.after_equity_weights || {})) {
    lines.push(["Min-var weight", sym, "Reference weight", "", pct, "Mathematical benchmark"].map(_csvCell).join(","));
  }
  for (const r of consensus?.rows || []) {
    lines.push(["External analyst consensus", r.symbol, r.consensus, r.target_mean ?? "", r.upside_pct ?? "", `Analysts: ${r.analysts || 0} (${r.source})`].map(_csvCell).join(","));
  }
  const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "risklens_analysis_report.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

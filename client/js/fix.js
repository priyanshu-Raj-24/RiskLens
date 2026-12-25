(async () => {
  if (!initShell("fix.html")) return;
  const out = document.getElementById("result");
  const nextBtn = document.getElementById("next-btn");
  const explainEl = document.getElementById("explain");
  const badgeEl = document.getElementById("explain-badge");
  const portfolio = loadJSON("portfolio");
  const profile = loadJSON("profile");
  const cash = Number(sessionStorage.getItem("cash") || 0);

  const payload = { holdings: portfolio.holdings, profile, cash };

  try {
    const d = await apiFetch("/api/fix", payload);
    sessionStorage.setItem("fixDone", "1");
    nextBtn.classList.remove("disabled");
    refreshStepper("fix.html");
    const noteBanner = d.note ? `<div class="banner warn">${escapeHtml(d.note)}</div>` : "";
    const relaxedBanner = d.relaxed && d.relaxed.length
      ? `<div class="banner info"><strong>Relaxed limits (only as far as needed):</strong> ${escapeHtml(d.relaxed.join(" · "))}</div>`
      : "";
    const toleranceBanner = d.after_exceeds_warning
      ? `<div class="banner warn">${escapeHtml(d.after_exceeds_warning)}</div>`
      : "";

    let step3Banner = "";
    if (d.score_improved === false) {
      const fell = d.fell_subscores && d.fell_subscores.length
        ? d.fell_subscores.map((f) => `${f.name} (${f.before} → ${f.after})`).join(", ")
        : "none";
      step3Banner = `<div class="banner warn"><strong>Step 3 check:</strong> Health score did not improve (${d.before.score} → ${d.after.score}). Sub-scores that fell: ${escapeHtml(fell)}.</div>`;
    } else if (d.no_equity_comparison) {
      step3Banner = `<div class="banner info">One side holds no equity, so Risk fit and Crash fit are compared directly instead of a headline score.</div>`;
    }

    const assetCards = ["equity", "debt", "gold", "cash"].map((k) => {
      const v = d.asset_trades[k] || 0;
      const cls = v > 0 ? "pos" : v < 0 ? "neg" : "muted";
      const action = v > 0 ? "Add" : v < 0 ? "Reduce" : "No change";
      return `
        <div class="kpi">
          <div class="label">${k}</div>
          <div class="value ${cls}" style="font-size:1.3rem;">${fmtINR(v, true)}</div>
          <div class="sub">${action}</div>
        </div>`;
    }).join("");

    const tradeEntries = Object.entries(d.trades || {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    const tradesTable = tradeEntries.length
      ? `<table>
          <thead><tr><th>Holding / Asset</th><th>Action</th><th class="num">Amount (₹)</th></tr></thead>
          <tbody>
            ${tradeEntries.map(([name, v]) => `
              <tr>
                <td>${escapeHtml(name)}</td>
                <td><span class="badge ${v > 0 ? "good" : "warn"}">${v > 0 ? "Buy / add" : "Sell / reduce"}</span></td>
                <td class="num ${v > 0 ? "pos" : "neg"}">${fmtINR(v, true)}</td>
              </tr>`).join("")}
          </tbody>
        </table>`
      : `<p class="muted">No trades needed — portfolio already matches the target mix.</p>`;

    const eqWeights = Object.entries(d.after_equity_weights || {});
    const weightsHtml = eqWeights.length
      ? eqWeights.map(([sym, pct]) => {
          const tip = `${sym}\nTarget weight||${pct}% of equity\n~Min-variance optimized (caps applied)`;
          return `
          <div class="bar-row" data-tip="${escapeHtml(tip)}">
            <div class="bar-head"><span><strong>${escapeHtml(sym)}</strong></span><span>${pct}% of equity</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, pct)}%;"></div></div>
          </div>`;
        }).join("")
      : `<p class="muted">No equity allocation (target equity is 0%).</p>`;

    const scoreLine = d.no_equity_comparison
      ? `Risk fit: ${d.before.subscores["Risk fit"]} → ${d.after.subscores["Risk fit"]} · Crash fit: ${d.before.subscores["Crash fit"] ?? "n/a"} → ${d.after.subscores["Crash fit"] ?? "n/a"}`
      : `Score: ${d.before.score ?? "n/a"} → ${d.after.score ?? "n/a"}`;

    const exportBtn = document.getElementById("export-csv");
    if (exportBtn) {
      exportBtn.disabled = false;
      exportBtn.onclick = () => downloadTradePlanCSV(d, profile);
    }

    out.innerHTML = `
      ${noteBanner}
      ${relaxedBanner}
      ${step3Banner}
      ${toleranceBanner}

      <div class="banner info">
        <strong>Summary:</strong> March 2020 fall ${fmtPct(d.before.fall, "not enough data")} → ${fmtPct(d.after.fall, "not enough data")} · ${scoreLine}
      </div>

      <h2 style="margin-top:8px;">Rupee changes by asset class</h2>
      <div class="grid">${assetCards}</div>

      <h2>Rupee buy / sell plan</h2>
      ${tradesTable}

      <h2>Optimized equity weights (sums to 100%)</h2>
      ${weightsHtml}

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
  // Keep formula-injection guard for text strings, never break real numbers
  const isNum = /^-?\d+(?:\.\d+)?$/.test(s);
  const safe = !isNum && /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

function downloadTradePlanCSV(d, profile) {
  const lines = [
    ["Section", "Name", "Action", "Amount (INR)", "Target Equity (%)"].map(_csvCell).join(","),
  ];
  for (const k of ["equity", "debt", "gold", "cash"]) {
    const v = d.asset_trades?.[k] || 0;
    const action = v > 0 ? "Add" : v < 0 ? "Reduce" : "No change";
    lines.push(["Asset class", k, action, v, k === "equity" ? profile.target_equity : ""].map(_csvCell).join(","));
  }
  for (const [name, v] of Object.entries(d.trades || {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))) {
    lines.push(["Trade", name, v > 0 ? "Buy / add" : "Sell / reduce", v, ""].map(_csvCell).join(","));
  }
  for (const [sym, pct] of Object.entries(d.after_equity_weights || {})) {
    lines.push(["Optimized equity weight", sym, "Hold target", "", pct].map(_csvCell).join(","));
  }
  const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "risklens_trade_plan.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

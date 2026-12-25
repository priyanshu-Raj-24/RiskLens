const FORMULAS = {
  "Risk fit": "100 − 2.5 × |actual − target equity %|",
  "Concentration": "100 × N / 15 (look-through effective holdings)",
  "Correlation": "100 × (0.8 − avg pairwise corr) / 0.6",
  "Sector": "100 × (0.60 − largest sector share) / 0.35",
  "Crash fit": "100 − 4 × excess March 2020 fall over tolerance",
};

(async () => {
  if (!initShell("health.html")) return;
  const out = document.getElementById("result");
  const nextBtn = document.getElementById("next-btn");
  const portfolio = loadJSON("portfolio");
  const profile = loadJSON("profile");
  const cash = Number(sessionStorage.getItem("cash") || 0);

  try {
    const d = await apiFetch("/api/health", { holdings: portfolio.holdings, profile, cash });
    sessionStorage.setItem("healthDone", "1");
    nextBtn.classList.remove("disabled");
    refreshStepper("health.html");
    const noteBanner = d.note ? `<div class="banner warn">${escapeHtml(d.note)}</div>` : "";
    const crashNote = d.not_enough_data
      ? `<div class="banner info">March 2020 replay: <strong>not enough data</strong> (${d.crash_coverage}% covered, under 80%). Crash fit weight was spread proportionally across the other applicable sub-scores.</div>`
      : "";

    const scoreText = d.score === null ? "Not applicable" : `${d.score} / 100`;
    const fallText = d.fall === null ? "Not enough data" : fmtPct(d.fall);

    const riskCards = d.top_risk_details && d.top_risk_details.length
      ? d.top_risk_details.map((r, i) => `
          <div class="kpi" style="border-left:4px solid #dc2626;">
            <div class="label">#${i + 1} biggest risk · impact ${r.impact}</div>
            <div class="value" style="font-size:1.15rem;">${escapeHtml(r.name)} (${r.score}/100)</div>
            <div class="sub">${escapeHtml(r.description)}</div>
          </div>`).join("")
      : `<div class="banner good">No material risks flagged — all active sub-scores are 100.</div>`;

    const allParts = ["Risk fit", "Concentration", "Correlation", "Sector", "Crash fit"];
    const subRows = allParts.map((name) => {
      const val = d.subscores[name];
      const w = d.weights_used[name];
      if (val === undefined) {
        const why = name === "Crash fit" ? "excluded (under 80% 2020 data)" : "not applicable (no equity)";
        return `
          <div class="bar-row">
            <div class="bar-head"><span><strong>${escapeHtml(name)}</strong></span><span class="muted">${why}</span></div>
            <div class="bar-meta">${escapeHtml(FORMULAS[name])}</div>
          </div>`;
      }
      return `
        <div class="bar-row">
          <div class="bar-head">
            <span><strong>${escapeHtml(name)}</strong> <span class="muted">(weight ${w}%)</span></span>
            <span><strong>${val}/100</strong></span>
          </div>
          <div class="bar-track">
            <div class="bar-fill ${scoreTone(val)}" style="width:${val}%;"></div>
          </div>
          <div class="bar-meta">${escapeHtml(FORMULAS[name])}</div>
        </div>`;
    }).join("");

    const sectors = d.metrics.sector_breakdown || {};
    const sectorHtml = Object.keys(sectors).length
      ? Object.entries(sectors).map(([sec, pct]) => `
          <div class="bar-row">
            <div class="bar-head">
              <span>${escapeHtml(sec)}</span>
              <span class="${pct > 30 ? "neg" : ""}">${pct}%${pct > 30 ? " (above 30% cap)" : ""}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill ${pct > 30 ? "bad" : "good"}" style="width:${Math.min(100, pct)}%;"></div>
              <div class="bar-cap" style="left:30%;" title="30% sector cap"></div>
            </div>
          </div>`).join("") + `<p class="muted" style="font-size:0.8rem;margin:6px 0 0;">Red marker shows the 30% sector cap after ETF look-through.</p>`
      : `<p class="muted">Not applicable (no equity holdings).</p>`;

    out.innerHTML = `
      ${noteBanner}
      ${crashNote}
      <div class="grid">
        <div class="kpi">
          <div class="label">Health score</div>
          <div class="value">${scoreText}</div>
          <div class="sub">${d.has_equity ? "Weighted sum of active sub-scores" : "No equity — partial metrics only"}</div>
        </div>
        <div class="kpi">
          <div class="label">March 2020 fall</div>
          <div class="value">${fallText}</div>
          <div class="sub">Tolerance: ${profile.tolerance}% · Coverage: ${d.crash_coverage}%</div>
        </div>
        <div class="kpi">
          <div class="label">Equity share</div>
          <div class="value">${fmtPct(d.metrics.equity_share)}</div>
          <div class="sub">Target: ${profile.target_equity}% (${escapeHtml(profile.profile)})</div>
        </div>
        <div class="kpi">
          <div class="label">Effective N / Largest</div>
          <div class="value">${d.metrics.effective_n ?? "n/a"} / ${d.metrics.largest_position_share !== null ? d.metrics.largest_position_share + "%" : "n/a"}</div>
          <div class="sub">Avg corr: ${d.metrics.avg_correlation ?? "n/a"}</div>
        </div>
      </div>

      <h2>Top 3 risks</h2>
      <div class="grid">${riskCards}</div>

      <h2>Five sub-scores</h2>
      ${subRows}

      <h2>Look-through sector exposure</h2>
      ${sectorHtml}

      ${renderAnalysisSections(d.analysis, profile.target_equity)}

      <p class="meta-foot">
        Source: ${escapeHtml(d.data_source)} adjusted prices as of ${escapeHtml(d.data_as_of)} · ETF constituents as of ${escapeHtml(d.etf_as_of)}.
      </p>`;
  } catch (err) {
    invalidateFrom("health");
    nextBtn.classList.add("disabled");
    refreshStepper("health.html");
    out.innerHTML = `<div class="banner bad">${escapeHtml(err.message)}</div>`;
  }
})();

function renderAnalysisSections(analysis, targetEquity) {
  if (!analysis) return "";
  const donut = renderAssetDonutSVG(analysis.asset_mix, targetEquity);

  const overlapBanner = analysis.direct_etf_overlaps && analysis.direct_etf_overlaps.length
    ? `<div class="banner warn"><strong>Hidden overlap detected:</strong> You hold ${analysis.direct_etf_overlaps.length} stock(s) both directly and inside your ETF(s): ${escapeHtml(analysis.direct_etf_overlaps.map((o) => `${o.symbol} (${o.direct_pct}% direct + ${o.etf_pct}% ETF = ${o.total_pct}%)`).join(", "))}.</div>`
    : (analysis.has_equity ? `<div class="banner good">No direct stock ↔ ETF double-counting detected in your current holdings.</div>` : "");

  const topRows = analysis.top_lookthrough && analysis.top_lookthrough.length
    ? `<table>
        <thead>
          <tr><th>Stock</th><th>Sector</th><th class="num">Direct %</th><th class="num">Via ETF %</th><th class="num">Total %</th><th class="num">Value (₹)</th></tr>
        </thead>
        <tbody>
          ${analysis.top_lookthrough.map((r) => `
            <tr>
              <td><strong>${escapeHtml(r.symbol)}</strong> ${r.exceeds_cap ? `<span class="badge bad">&gt;15% cap</span>` : ""}</td>
              <td>${escapeHtml(r.sector)}</td>
              <td class="num">${r.direct_pct}%</td>
              <td class="num">${r.etf_pct}%</td>
              <td class="num ${r.exceeds_cap ? "neg" : ""}"><strong>${r.total_pct}%</strong></td>
              <td class="num">${fmtINR(r.total_value)}</td>
            </tr>`).join("")}
        </tbody>
      </table>`
    : `<p class="muted">Not applicable (no equity holdings).</p>`;

  const etfPairs = analysis.etf_pair_overlaps && analysis.etf_pair_overlaps.length
    ? `<table>
        <thead><tr><th>ETF pair</th><th class="num">Common stocks</th><th class="num">Constituent overlap</th><th>Status</th></tr></thead>
        <tbody>
          ${analysis.etf_pair_overlaps.map((p) => `
            <tr>
              <td>${escapeHtml(p.etf_a)} ↔ ${escapeHtml(p.etf_b)}</td>
              <td class="num">${p.common_stocks}</td>
              <td class="num">${p.overlap_pct}%</td>
              <td>${p.both_held ? `<span class="badge warn">Both held</span>` : `<span class="badge info">Reference</span>`}</td>
            </tr>`).join("")}
        </tbody>
      </table>`
    : "";

  return `
    <h2>Current asset allocation</h2>
    ${donut}

    <h2>Top 10 true look-through stock exposures</h2>
    ${overlapBanner}
    ${topRows}

    ${etfPairs ? `<h3>Index ETF constituent overlap</h3>${etfPairs}` : ""}`;
}

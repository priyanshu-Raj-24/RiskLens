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
  const insightsWrap = document.getElementById("insights-wrap");
  const nextBtn = document.getElementById("next-btn");
  const portfolio = loadJSON("portfolio");
  const profile = loadJSON("profile");
  const cash = Number(sessionStorage.getItem("cash") || 0);
  const payload = { holdings: portfolio.holdings, profile, cash };

  try {
    const d = await apiFetch("/api/health", payload);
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
          <div class="kpi" style="border-left:4px solid #fb7185;">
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
        const tip = `${name}\nStatus||${why}\n~${FORMULAS[name]}`;
        return `
          <div class="bar-row" data-tip="${escapeHtml(tip)}">
            <div class="bar-head"><span><strong>${escapeHtml(name)}</strong></span><span class="muted">${why}</span></div>
            <div class="bar-meta">${escapeHtml(FORMULAS[name])}</div>
          </div>`;
      }
      const impact = ((w / 100) * (100 - val)).toFixed(1);
      const tip = `${name}\nScore||${val}/100\nWeight||${w}%\nRisk impact||${impact}\n~${FORMULAS[name]}`;
      return `
        <div class="bar-row" data-tip="${escapeHtml(tip)}">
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
      ? Object.entries(sectors).map(([sec, pct]) => {
          const tip = `${sec}\nEquity share||${pct}%\nCap limit||30%\n~${pct > 30 ? "Exceeds 30% look-through cap" : "Within 30% look-through cap"}`;
          return `
          <div class="bar-row" data-tip="${escapeHtml(tip)}">
            <div class="bar-head">
              <span>${escapeHtml(sec)}</span>
              <span class="${pct > 30 ? "neg" : ""}">${pct}%${pct > 30 ? " (above 30% cap)" : ""}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill ${pct > 30 ? "bad" : "good"}" style="width:${Math.min(100, pct)}%;"></div>
              <div class="bar-cap" style="left:30%;" title="30% sector cap"></div>
            </div>
          </div>`;
        }).join("") + `<p class="muted" style="font-size:0.8rem;margin:6px 0 0;">Coral marker shows the 30% sector cap after ETF look-through.</p>`
      : `<p class="muted">Not applicable (no equity holdings).</p>`;

    out.innerHTML = `
      ${noteBanner}
      ${crashNote}
      <div class="grid">
        <div class="kpi">
          <div class="label">Health score</div>
          <div class="value" style="color:var(--primary);">${scoreText}</div>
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

      <div class="split-2" style="margin-top:14px;">
        <div>
          <h2 style="margin-top:0;">Health radar (5 sub-scores)</h2>
          ${renderRadarSVG(d.subscores, d.weights_used, d.score)}
        </div>
        <div>
          <h2 style="margin-top:0;">Sub-score breakdown</h2>
          ${subRows}
        </div>
      </div>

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
    insightsWrap.innerHTML = "";
    out.innerHTML = `<div class="banner bad">${escapeHtml(err.message)}</div>`;
    return;
  }

  // Load fast deep-analytics suite (/api/insights)
  try {
    const ins = await apiFetch("/api/insights", payload);
    renderInsights(insightsWrap, ins);
  } catch (err) {
    insightsWrap.innerHTML = `<div class="banner warn">Deep analytics unavailable: ${escapeHtml(err.message)}</div>`;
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

function renderInsights(wrap, ins) {
  const hist = ins.history;
  const rm = ins.risk_metrics;
  const corr = ins.correlation;
  const flow = ins.flow;
  const fund = ins.fundamentals;

  const historyCard = `
    <div class="card">
      <div class="card-head">
        <h2>Historical backcast vs Nifty 50 ETF</h2>
        <div class="pill-group" id="hist-ranges">
          ${["3M", "6M", "1Y", "2Y", "ALL"].map((k) => `<button type="button" data-range="${k}" class="${k === "ALL" ? "active" : ""}">${k}</button>`).join("")}
        </div>
      </div>
      <p class="muted" style="margin-top:0;font-size:0.84rem;">${escapeHtml(hist?.note || "")}</p>
      <div id="hist-chart">${renderHistorySVG(hist, "ALL", true)}</div>
    </div>`;

  const flowCard = `
    <div class="card">
      <h2 style="margin-top:0;">Diversification flow (Equity → Sector → Stock)</h2>
      <p class="muted" style="margin-top:0;font-size:0.84rem;">Look-through ribbon map showing where your equity capital actually concentrates.</p>
      ${renderSankeySVG(flow)}
    </div>`;

  const corrCard = `
    <div class="card">
      <h2 style="margin-top:0;">Correlation matrix & diversifiers</h2>
      ${renderCorrMatrixHTML(corr)}
    </div>`;

  const riskCard = rm && rm.available ? `
    <div class="card">
      <div class="card-head">
        <h2>Risk metrics suite (${rm.months} common months)</h2>
        <div class="pill-group" id="risk-tabs">
          <button type="button" data-metric="volatility" class="active">Volatility</button>
          <button type="button" data-metric="max_drawdown">Max drawdown</button>
          <button type="button" data-metric="beta">Beta</button>
        </div>
      </div>
      <div class="grid" style="margin-bottom:16px;">
        <div class="kpi"><div class="label">Portfolio volatility</div><div class="value">${rm.portfolio.volatility}%</div><div class="sub">vs Nifty ${rm.benchmark.volatility}%</div></div>
        <div class="kpi"><div class="label">Max drawdown (60m)</div><div class="value neg">${rm.portfolio.max_drawdown}%</div><div class="sub">vs Nifty ${rm.benchmark.max_drawdown}%</div></div>
        <div class="kpi"><div class="label">Portfolio beta</div><div class="value">${rm.portfolio.beta}×</div><div class="sub">1.0 = Nifty 50 proxy</div></div>
        <div class="kpi"><div class="label">Sharpe ratio</div><div class="value">${rm.portfolio.sharpe}</div><div class="sub">vs Nifty ${rm.benchmark.sharpe} (rf ${rm.rf_rate_pct}%)</div></div>
        <div class="kpi"><div class="label">Sortino ratio</div><div class="value">${rm.portfolio.sortino}</div><div class="sub">Downside risk only</div></div>
        <div class="kpi"><div class="label">Top-3 concentration</div><div class="value">${rm.portfolio.top3_concentration}%</div><div class="sub">Look-through equity</div></div>
      </div>
      <div id="holding-risk-bars"></div>
    </div>` : "";

  const fundCard = `
    <div class="card">
      <h2 style="margin-top:0;">Valuation ratios & trailing dividend yields</h2>
      ${fund && fund.available
        ? `<p class="muted" style="margin-top:0;font-size:0.84rem;">Source: ${escapeHtml(fund.source)}, as of ${escapeHtml(fund.as_of)}.</p>
           <table>
             <thead><tr><th>Symbol</th><th class="num">P/E</th><th class="num">P/B</th><th class="num">ROE %</th><th class="num">Debt/Eq</th><th class="num">Div yield %</th></tr></thead>
             <tbody>
               ${fund.rows.map((r) => `
                 <tr>
                   <td><strong>${escapeHtml(r.symbol)}</strong></td>
                   <td class="num">${r.pe ?? "—"}</td>
                   <td class="num">${r.pb ?? "—"}</td>
                   <td class="num">${r.roe_pct ?? "—"}</td>
                   <td class="num">${r.debt_to_equity ?? "—"}</td>
                   <td class="num">${r.dividend_yield_pct ?? "—"}</td>
                 </tr>`).join("")}
             </tbody>
           </table>`
        : `<div class="banner info" style="margin-bottom:0;">
             Optional free local snapshot not downloaded yet. No API key needed — when online, run
             <code>python engine/scripts/download_fundamentals.py</code> to populate P/E, P/B, ROE, Debt/Equity, and trailing dividend yields.
           </div>`}
    </div>`;

  wrap.innerHTML = historyCard + flowCard + corrCard + riskCard + fundCard;

  // Wire timeframe toggle buttons
  wrap.querySelectorAll("#hist-ranges button").forEach((btn) => {
    btn.addEventListener("click", () => {
      wrap.querySelectorAll("#hist-ranges button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("hist-chart").innerHTML = renderHistorySVG(hist, btn.dataset.range, true);
    });
  });

  // Wire correlation cell hover readout
  const readout = document.getElementById("corr-readout");
  wrap.querySelectorAll("td.corr-cell[data-pair]").forEach((td) => {
    td.addEventListener("mouseenter", () => {
      if (readout) readout.textContent = td.dataset.pair;
    });
  });

  // Wire per-holding risk metric tabs
  if (rm && rm.available) {
    const drawBars = (metric) => {
      const container = document.getElementById("holding-risk-bars");
      if (!container) return;
      const rows = [
        ...rm.per_holding.map((r) => ({
          label: r.symbol.replace(".NS", ""),
          val: r[metric],
          weight: r.weight_pct,
          vol: r.volatility,
          dd: r.max_drawdown,
          beta: r.beta,
          tone: metric === "beta" ? (r[metric] > 1.1 ? "bad" : "good") : "",
        })),
        {
          label: "Portfolio",
          val: rm.portfolio[metric],
          vol: rm.portfolio.volatility,
          dd: rm.portfolio.max_drawdown,
          beta: rm.portfolio.beta,
          tone: "good",
        },
        {
          label: "Nifty 50 (proxy)",
          val: rm.benchmark[metric],
          vol: rm.benchmark.volatility,
          dd: rm.benchmark.max_drawdown,
          beta: rm.benchmark.beta,
          tone: "muted-bar",
        },
      ];
      rows.sort((a, b) => b.val - a.val);
      const maxVal = Math.max(0.1, ...rows.map((r) => Math.abs(r.val)));
      const suffix = metric === "beta" ? "×" : "%";
      container.innerHTML = rows.map((r) => {
        const wLine = r.weight !== undefined ? `\nPortfolio weight||${r.weight}%` : "";
        const tip = `${r.label}${wLine}\nVolatility||${r.vol}%\nMax drawdown||${r.dd}%\nBeta||${r.beta}×`;
        return `
        <div class="bar-row" data-tip="${escapeHtml(tip)}">
          <div class="bar-head"><span><strong>${escapeHtml(r.label)}</strong></span><span>${r.val}${suffix}</span></div>
          <div class="bar-track"><div class="bar-fill ${r.tone}" style="width:${Math.min(100, Math.abs(r.val) / maxVal * 100)}%;"></div></div>
        </div>`;
      }).join("");
    };
    drawBars("volatility");
    wrap.querySelectorAll("#risk-tabs button").forEach((btn) => {
      btn.addEventListener("click", () => {
        wrap.querySelectorAll("#risk-tabs button").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        drawBars(btn.dataset.metric);
      });
    });
  }
}

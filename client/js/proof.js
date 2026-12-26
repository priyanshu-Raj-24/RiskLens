(async () => {
  if (!initShell("proof.html")) return;
  const startOver = document.getElementById("start-over");
  if (startOver) {
    startOver.addEventListener("click", () => {
      sessionStorage.clear();
      window.location.href = "index.html";
    });
  }
  const printBtn = document.getElementById("print-report");
  if (printBtn) {
    printBtn.addEventListener("click", () => window.print());
  }
  const analyticsWrap = document.getElementById("analytics-wrap");
  const out = document.getElementById("result");
  const portfolio = loadJSON("portfolio");
  const profile = loadJSON("profile");
  const cash = Number(sessionStorage.getItem("cash") || 0);

  try {
    const d = await apiFetch("/api/fix", { holdings: portfolio.holdings, profile, cash });
    const noteBanner = d.note ? `<div class="banner warn">${escapeHtml(d.note)}</div>` : "";
    const toleranceBanner = d.after_exceeds_warning
      ? `<div class="banner warn">${escapeHtml(d.after_exceeds_warning)}</div>`
      : "";

    const fmtDelta = (v) => {
      if (v === null || v === undefined) return "not enough data";
      const s = v > 0 ? `+${v}` : `${v}`;
      return `${s} pp`;
    };

    const splitCards = `
      <div class="grid" style="margin:14px 0;">
        <div class="kpi">
          <div class="label">Change from equity share</div>
          <div class="value" style="font-size:1.35rem;">${fmtDelta(d.equity_share_change)}</div>
          <div class="sub">Target equity with current stock mix vs before</div>
        </div>
        <div class="kpi">
          <div class="label">Change from stock weights</div>
          <div class="value" style="font-size:1.35rem;">${fmtDelta(d.stock_weights_change)}</div>
          <div class="sub">Optimized weights vs current stock mix</div>
        </div>
        <div class="kpi">
          <div class="label">Benchmark (proxy)</div>
          <div class="value" style="font-size:1.35rem;">${fmtPct(d.benchmark?.march_2020_fall, "n/a")}</div>
          <div class="sub">${escapeHtml(d.benchmark?.label || "NIFTYBEES.NS")}</div>
        </div>
      </div>`;

    const svgChart = renderDrawdownSVG(d.before.dates, [
      { label: "Before", values: d.before.drawdown, color: "#dc2626", width: 2.3 },
      { label: "Target equity, current mix", values: d.middle.drawdown, color: "#d97706", width: 2, dash: "5,4" },
      { label: "Min-var model", values: d.after.drawdown, color: "#16a34a", width: 2.5 },
      { label: "Nifty 50 ETF (proxy)", values: d.benchmark_drawdown, color: "#64748b", width: 1.5, dash: "2,3" },
    ]);

    const fmtScore = (col) => {
      if (!d[col].has_equity) return "not applicable";
      if (d.no_equity_comparison) return `${d[col].score} (not compared)`;
      return d[col].score ?? "n/a";
    };

    const fmtVol = (col) => {
      const v = d.stats[col].volatility;
      return v === null || v === undefined ? "n/a" : `${v}%`;
    };

    const compareSub = ["Risk fit", "Crash fit", "Concentration", "Correlation", "Sector"].filter((k) =>
      d.no_equity_comparison ? (k === "Risk fit" || k === "Crash fit") : true
    );

    const noEqNote = d.no_equity_comparison
      ? `<div class="banner info">One side holds no equity: Concentration, Correlation, and Sector show "not applicable" on that side. Only Risk fit and Crash fit are compared directly — no partial vs full headline score comparison is shown.</div>`
      : "";

    const scoreNote = d.score_improved === false
      ? `<div class="banner warn">Health score did not improve (${d.before.score} → ${d.after.score}). Sub-scores that fell: ${escapeHtml((d.fell_subscores || []).map((f) => `${f.name} (${f.before} → ${f.after})`).join(", "))}.</div>`
      : "";

    out.innerHTML = `
      ${noteBanner}
      <div class="banner info" style="font-size:0.98rem;"><strong>${escapeHtml(d.march_2020_text)}</strong></div>
      ${toleranceBanner}
      ${scoreNote}
      ${noEqNote}

      ${splitCards}

      <div class="bento-2">
        <div class="card">
          <h2>March 2020 Drawdown Replay</h2>
          <p class="muted" style="margin-top:0;font-size:0.8rem;">1 Jan – 31 Mar 2020 peak-to-trough fall. Hover for exact daily figures.</p>
          ${svgChart}
        </div>
        <div class="card">
          <h2>Side-by-Side Comparison</h2>
          <table>
            <thead>
              <tr>
                <th>Metric</th>
                <th class="num">Before</th>
                <th class="num">Target eq, same mix</th>
                <th class="num">Min-var model</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>March 2020 fall</strong></td>
                <td class="num">${fmtPct(d.before.fall, "not enough data")}</td>
                <td class="num">${fmtPct(d.middle.fall, "not enough data")}</td>
                <td class="num">${fmtPct(d.after.fall, "not enough data")}</td>
              </tr>
              <tr>
                <td>Coverage</td>
                <td class="num">${d.before.crash_coverage}%</td>
                <td class="num">${d.middle.crash_coverage}%</td>
                <td class="num">${d.after.crash_coverage}%</td>
              </tr>
              <tr>
                <td>Equity share</td>
                <td class="num">${d.stats.before.equity_share}%</td>
                <td class="num">${d.stats.middle.equity_share}%</td>
                <td class="num">${d.stats.after.equity_share}%</td>
              </tr>
              <tr>
                <td>Volatility (ann.)</td>
                <td class="num">${fmtVol("before")}</td>
                <td class="num">${fmtVol("middle")}</td>
                <td class="num">${fmtVol("after")}</td>
              </tr>
              <tr>
                <td>Largest stock</td>
                <td class="num">${d.stats.before.largest}%</td>
                <td class="num">${d.stats.middle.largest}%</td>
                <td class="num">${d.stats.after.largest}%</td>
              </tr>
              <tr>
                <td><strong>Health score</strong></td>
                <td class="num"><strong>${fmtScore("before")}</strong></td>
                <td class="num"><strong>${fmtScore("middle")}</strong></td>
                <td class="num"><strong>${fmtScore("after")}</strong></td>
              </tr>
              ${compareSub.map((k) => `
                <tr>
                  <td class="muted">${escapeHtml(k)}</td>
                  <td class="num">${d.before.subscores[k] ?? "n/a"}</td>
                  <td class="num">${d.middle.subscores[k] ?? "n/a"}</td>
                  <td class="num">${d.after.subscores[k] ?? "n/a"}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <p class="meta-foot">
        Source: ${escapeHtml(d.data_source)} adjusted prices as of ${escapeHtml(d.as_of)} · ETF constituents as of ${escapeHtml(d.etf_as_of)} · Benchmark proxy: ${escapeHtml(d.benchmark?.label || "NIFTYBEES.NS")}.
      </p>`;
  } catch (err) {
    out.innerHTML = `<div class="banner bad">${escapeHtml(err.message)}</div>`;
  }

  // Load stretch investor insights (walk-forward out-of-sample backtest + efficient frontier)
  if (!analyticsWrap) return;
  try {
    const a = await apiFetch("/api/analytics", { holdings: portfolio.holdings, profile, cash });
    const bt = a.backtest;
    const btHtml = bt && bt.available
      ? `
        <p class="muted" style="margin-top:4px;">${escapeHtml(bt.window_note)}</p>
        ${renderBacktestSVG(bt.dates, [
          { label: "Before (static)", values: bt.before_index, color: "#dc2626", width: 2.2 },
          { label: "Walk-forward min-var", values: bt.after_index, color: "#16a34a", width: 2.5 },
          { label: "Nifty 50 ETF (proxy)", values: bt.benchmark_index, color: "#64748b", width: 1.6, dash: "3,3" },
        ])}
        <table style="margin-top:10px;">
          <thead><tr><th>Strategy (₹100 start)</th><th class="num">Total return</th><th class="num">Realized volatility</th><th class="num">Max drawdown</th></tr></thead>
          <tbody>
            <tr><td>Before (static mix)</td><td class="num">${bt.metrics.before.total_return}%</td><td class="num">${bt.metrics.before.realized_vol}%</td><td class="num">${bt.metrics.before.max_drawdown}%</td></tr>
            <tr><td><strong>Walk-forward min-var</strong></td><td class="num"><strong>${bt.metrics.after.total_return}%</strong></td><td class="num"><strong>${bt.metrics.after.realized_vol}%</strong></td><td class="num"><strong>${bt.metrics.after.max_drawdown}%</strong></td></tr>
            <tr><td class="muted">Nifty 50 ETF (proxy)</td><td class="num">${bt.metrics.benchmark.total_return}%</td><td class="num">${bt.metrics.benchmark.realized_vol}%</td><td class="num">${bt.metrics.benchmark.max_drawdown}%</td></tr>
          </tbody>
        </table>`
      : `<p class="muted">${escapeHtml(bt?.reason || "Walk-forward backtest unavailable.")}</p>`;

    const fr = a.frontier;
    const frHtml = fr && fr.available
      ? `<p class="muted" style="margin-top:4px;">${escapeHtml(fr.note)} (${fr.months} common months).</p>${renderFrontierSVG(fr)}`
      : `<p class="muted">${escapeHtml(fr?.reason || "Efficient frontier unavailable.")}</p>`;

    analyticsWrap.innerHTML = `
      <div class="bento-2">
        <div class="card">
          <h2>Walk-Forward Out-of-Sample Backtest</h2>
          ${btHtml}
        </div>
        <div class="card">
          <h2>Efficient Frontier (Equity Universe)</h2>
          ${frHtml}
        </div>
      </div>`;
  } catch (err) {
    analyticsWrap.innerHTML = `<div class="banner warn">Advanced analytics unavailable: ${escapeHtml(err.message)}</div>`;
  }
})();

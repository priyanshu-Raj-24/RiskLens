(async () => {
  if (!initShell("proof.html")) return;
  const startOver = document.getElementById("start-over");
  if (startOver) {
    startOver.addEventListener("click", () => {
      sessionStorage.clear();
      window.location.href = "dashboard.html";
    });
  }
  const printBtn = document.getElementById("print-report");
  if (printBtn) {
    printBtn.addEventListener("click", () => window.print());
  }

  const out = document.getElementById("result");
  const analyticsWrap = document.getElementById("analytics-wrap");
  const portfolio = loadJSON("portfolio");
  const profile = loadJSON("profile");
  const cash = Number(sessionStorage.getItem("cash") || 0);
  const payload = { holdings: portfolio.holdings, profile, cash };

  const fmtDelta = (v) => {
    if (v === null || v === undefined) return "not enough data";
    return `${v > 0 ? `+${v}` : v} pp`;
  };

  function renderBootstrapSVG(bs) {
    const rows = [
      { label: "Current mix", color: "#fb7185", d: bs.before },
      { label: "Min-var model", color: "#34d399", d: bs.after },
    ];
    const allVals = rows.flatMap((r) => [r.d.p5, r.d.p90, 100 - bs.tolerance, 100]);
    const minV = Math.floor(Math.min(...allVals) / 5) * 5 - 3;
    const maxV = Math.ceil(Math.max(...allVals) / 5) * 5 + 3;
    const W = 680, H = 178, P = { l: 118, r: 24, t: 22, b: 32 };
    const iw = W - P.l - P.r;
    const x = (v) => P.l + ((v - minV) / (maxV - minV || 1)) * iw;

    let grid = "";
    for (let i = 0; i <= 5; i++) {
      const val = minV + ((maxV - minV) / 5) * i;
      const xx = x(val).toFixed(1);
      grid += `<line x1="${xx}" y1="${P.t}" x2="${xx}" y2="${H - P.b}" stroke="#27272A" stroke-width="1"/>`;
      grid += `<text x="${xx}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="#A1A1AA">₹${val.toFixed(0)}</text>`;
    }

    const baseX = x(100).toFixed(1);
    const tolX = x(100 - bs.tolerance).toFixed(1);
    const refLines = `
      <line x1="${tolX}" y1="${P.t}" x2="${tolX}" y2="${H - P.b}" stroke="#fb7185" stroke-width="1.3" stroke-dasharray="4,3"/>
      <text x="${tolX}" y="13" text-anchor="middle" font-size="9.5" fill="#fb7185">Tolerance (−${bs.tolerance}%)</text>
      <line x1="${baseX}" y1="${P.t}" x2="${baseX}" y2="${H - P.b}" stroke="#A1A1AA" stroke-width="1.2" stroke-dasharray="2,2"/>
      <text x="${baseX}" y="13" text-anchor="middle" font-size="9.5" fill="#D4D4D8">₹100 Start</text>`;

    const tracks = rows.map((r, i) => {
      const cy = P.t + 38 + i * 54;
      const tip = `${r.label} (12-mo bootstrap, ${bs.runs} runs)\nP5 worst tail||₹${r.d.p5}\nP10 bad year||₹${r.d.p10}\nMedian||₹${r.d.median}\nP90 strong year||₹${r.d.p90}\nLoss probability||${r.d.prob_loss}%\nTolerance breach||${r.d.prob_breach_tol}%`;
      return `
        <g data-tip="${escapeHtml(tip)}" style="cursor:pointer;">
          <text x="${P.l - 12}" y="${cy + 4}" text-anchor="end" font-size="12" font-weight="700" fill="${r.color}">${escapeHtml(r.label)}</text>
          <line x1="${x(r.d.p5).toFixed(1)}" y1="${cy}" x2="${x(r.d.p90).toFixed(1)}" y2="${cy}" stroke="${r.color}" stroke-opacity="0.38" stroke-width="4" stroke-linecap="round"/>
          <rect x="${x(r.d.p10).toFixed(1)}" y="${cy - 10}" width="${Math.max(4, x(r.d.p90) - x(r.d.p10)).toFixed(1)}" height="20" rx="5" fill="${r.color}" fill-opacity="0.22" stroke="${r.color}" stroke-width="1.5"/>
          <circle cx="${x(r.d.p5).toFixed(1)}" cy="${cy}" r="3.5" fill="${r.color}"/>
          <circle cx="${x(r.d.median).toFixed(1)}" cy="${cy}" r="6" fill="${r.color}" stroke="#09090B" stroke-width="2"/>
          <text x="${x(r.d.median).toFixed(1)}" y="${cy - 15}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#FAFAFA">Med ₹${r.d.median}</text>
          <text x="${x(r.d.p5).toFixed(1)}" y="${cy + 21}" text-anchor="middle" font-size="9.5" fill="#A1A1AA">P5 ₹${r.d.p5}</text>
          <text x="${x(r.d.p90).toFixed(1)}" y="${cy + 21}" text-anchor="middle" font-size="9.5" fill="#A1A1AA">P90 ₹${r.d.p90}</text>
        </g>`;
    }).join("");

    return `<div class="chart-wrap"><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="12-month bootstrap range chart">${grid}${refLines}${tracks}</svg></div>`;
  }

  function renderStressBarsSVG(scenarios) {
    const W = 680, H = 228, P = { l: 145, r: 46, t: 18, b: 22 };
    const iw = W - P.l - P.r;
    const maxDrop = Math.max(20, Math.ceil(Math.max(...scenarios.flatMap((s) => [Math.abs(s.before), Math.abs(s.after)])) / 5) * 5);
    const rowH = (H - P.t - P.b) / scenarios.length;

    const bars = scenarios.map((s, i) => {
      const y0 = P.t + i * rowH;
      const bw = Math.max(2, (Math.abs(s.before) / maxDrop) * iw);
      const aw = Math.max(2, (Math.abs(s.after) / maxDrop) * iw);
      const tip = `${s.label} (${s.type})\nCurrent mix||${s.before}%\nMin-var model||${s.after}%\n~Difference||${(Math.abs(s.before) - Math.abs(s.after)).toFixed(1)} pp less drop`;
      return `
        <g data-tip="${escapeHtml(tip)}" style="cursor:pointer;">
          <text x="${P.l - 10}" y="${(y0 + rowH * 0.44).toFixed(1)}" text-anchor="end" font-size="11.2" font-weight="600" fill="#E4E4E7">${escapeHtml(s.label)}</text>
          <text x="${P.l - 10}" y="${(y0 + rowH * 0.68).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#A1A1AA">${escapeHtml(s.type)}</text>
          <rect x="${P.l}" y="${(y0 + 7).toFixed(1)}" width="${bw.toFixed(1)}" height="12" rx="3" fill="#fb7185" fill-opacity="0.88"/>
          <text x="${(P.l + bw + 6).toFixed(1)}" y="${(y0 + 17).toFixed(1)}" font-size="10" font-weight="700" fill="#fda4af">${s.before}%</text>
          <rect x="${P.l}" y="${(y0 + 23).toFixed(1)}" width="${aw.toFixed(1)}" height="12" rx="3" fill="#34d399" fill-opacity="0.9"/>
          <text x="${(P.l + aw + 6).toFixed(1)}" y="${(y0 + 33).toFixed(1)}" font-size="10" font-weight="700" fill="#6ee7b7">${s.after}%</text>
        </g>`;
    }).join("");

    return `
      <div style="display:flex;gap:16px;font-size:0.78rem;margin-bottom:6px;color:#D4D4D8;">
        <span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#fb7185;margin-right:6px;"></span>Current mix</span>
        <span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#34d399;margin-right:6px;"></span>Min-var model</span>
      </div>
      <div class="chart-wrap"><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Stress scenario drawdown bars">
        <line x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}" stroke="#3F3F46" stroke-width="1.2"/>
        ${bars}
      </svg></div>`;
  }

  function renderRollingVolSVG(rv) {
    if (!rv || !rv.dates || rv.dates.length < 2) {
      return `<p class="muted">Not enough history for rolling 12-month volatility.</p>`;
    }
    const W = 720, H = 225, P = { t: 18, r: 20, b: 32, l: 48 };
    const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const all = [...rv.before, ...rv.after, ...rv.benchmark];
    const minY = Math.max(0, Math.floor(Math.min(...all) - 2));
    const maxY = Math.ceil(Math.max(...all) + 2);
    const n = rv.dates.length;
    const x = (i) => P.l + (i / (n - 1)) * iw;
    const y = (v) => P.t + ih - ((v - minY) / (maxY - minY || 1)) * ih;

    let grid = "";
    for (let i = 0; i <= 4; i++) {
      const val = minY + ((maxY - minY) / 4) * i;
      const yy = y(val);
      grid += `<line x1="${P.l}" y1="${yy.toFixed(1)}" x2="${W - P.r}" y2="${yy.toFixed(1)}" stroke="#27272A" stroke-width="1"/>`;
      grid += `<text x="${P.l - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#A1A1AA">${val.toFixed(0)}%</text>`;
    }
    const xLabels = [0, Math.floor((n - 1) / 2), n - 1].map((idx) =>
      `<text x="${x(idx).toFixed(1)}" y="${H - 9}" text-anchor="${idx === 0 ? "start" : idx === n - 1 ? "end" : "middle"}" font-size="10.5" fill="#A1A1AA">${escapeHtml(rv.dates[idx])}</text>`
    ).join("");

    const series = [
      { label: "Current mix", values: rv.before, color: "#fb7185", width: 2.2 },
      { label: "Min-var model", values: rv.after, color: "#10B981", width: 2.5 },
      { label: "Nifty 50 ETF (proxy)", values: rv.benchmark, color: "#D4D4D8", width: 1.5, dash: "3,3" },
    ];
    const paths = series.map((s) => {
      const d = s.values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""}/>`;
    }).join("");
    const chartId = registerChart({
      type: "timeseries", W, H, P, iw, dates: rv.dates, series, yFn: y,
      fmt: (v) => `${Number(v).toFixed(1)}% ann.`,
      note: "Rolling 12-month volatility",
    });
    const snapDots = series.map((s) =>
      `<circle class="rl-snap-dot" r="5" fill="${s.color}" stroke="#09090B" stroke-width="1.8" visibility="hidden"/>`
    ).join("");

    return `
      <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:0.78rem;margin-bottom:6px;">
        ${series.map((s) => `<span><span style="display:inline-block;width:12px;height:3px;background:${s.color};vertical-align:middle;margin-right:6px;"></span>${escapeHtml(s.label)}</span>`).join("")}
      </div>
      <div class="chart-wrap">
        <svg class="chart" viewBox="0 0 ${W} ${H}" data-chart-id="${chartId}" role="img" aria-label="Rolling 12-month volatility chart">
          ${grid}${paths}${xLabels}
          <line class="rl-crosshair" y1="${P.t}" y2="${P.t + ih}" stroke="#A1A1AA" stroke-width="1" stroke-dasharray="3,3" visibility="hidden"/>
          ${snapDots}
          <rect x="${P.l}" y="${P.t}" width="${iw}" height="${ih}" fill="transparent" style="cursor:crosshair;"/>
        </svg>
      </div>`;
  }

  // Load both endpoints in parallel for ~2x faster page rendering
  const [fixRes, anaRes] = await Promise.allSettled([
    apiFetch("/api/fix", payload),
    apiFetch("/api/analytics", payload),
  ]);

  if (fixRes.status === "fulfilled") {
    const d = fixRes.value;
    const noteBanner = d.note ? `<div class="banner warn">${escapeHtml(d.note)}</div>` : "";
    const toleranceBanner = d.after_exceeds_warning
      ? `<div class="banner warn">${escapeHtml(d.after_exceeds_warning)}</div>`
      : "";

    const splitCards = `
      <div class="grid" style="margin:14px 0 22px;">
        <div class="kpi">
          <div class="label">Change from equity share</div>
          <div class="value" style="font-size:1.35rem;">${fmtDelta(d.equity_share_change)}</div>
          <div class="sub">Target equity with current stock mix vs before</div>
        </div>
        <div class="kpi">
          <div class="label">Change from stock weights</div>
          <div class="value" style="font-size:1.35rem;">${fmtDelta(d.stock_weights_change)}</div>
          <div class="sub">Min-var model weights vs current stock mix</div>
        </div>
        <div class="kpi">
          <div class="label">Benchmark (proxy)</div>
          <div class="value" style="font-size:1.35rem;">${fmtPct(d.benchmark?.march_2020_fall, "n/a")}</div>
          <div class="sub">${escapeHtml(d.benchmark?.label || "NIFTYBEES.NS")}</div>
        </div>
      </div>`;

    const svgChart = renderDrawdownSVG(d.before.dates, [
      { label: "Current mix", values: d.before.drawdown, color: "#fb7185", width: 2.3 },
      { label: "Target eq, same mix", values: d.middle.drawdown, color: "#EAB308", width: 2, dash: "5,4" },
      { label: "Min-var model", values: d.after.drawdown, color: "#10B981", width: 2.5 },
      { label: "Nifty 50 ETF (proxy)", values: d.benchmark_drawdown, color: "#D4D4D8", width: 1.5, dash: "2,3" },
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
      ? `<div class="banner info">One side holds no equity: Concentration, Correlation, and Sector show "not applicable" on that side. Only Risk fit and Crash fit are compared directly.</div>`
      : "";
    const scoreNote = d.score_improved === false
      ? `<div class="banner warn">Health score did not rise (${d.before.score} → ${d.after.score}). Sub-scores lower: ${escapeHtml((d.fell_subscores || []).map((f) => `${f.name} (${f.before} → ${f.after})`).join(", "))}.</div>`
      : "";

    out.innerHTML = `
      ${noteBanner}
      <div class="banner info" style="font-size:0.96rem;"><strong>${escapeHtml(d.march_2020_text)}</strong></div>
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
              <tr><th>Metric</th><th class="num">Current</th><th class="num">Target eq</th><th class="num">Min-var model</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>March 2020 fall</strong></td><td class="num">${fmtPct(d.before.fall, "n/a")}</td><td class="num">${fmtPct(d.middle.fall, "n/a")}</td><td class="num">${fmtPct(d.after.fall, "n/a")}</td></tr>
              <tr><td>Coverage</td><td class="num">${d.before.crash_coverage}%</td><td class="num">${d.middle.crash_coverage}%</td><td class="num">${d.after.crash_coverage}%</td></tr>
              <tr><td>Equity share</td><td class="num">${d.stats.before.equity_share}%</td><td class="num">${d.stats.middle.equity_share}%</td><td class="num">${d.stats.after.equity_share}%</td></tr>
              <tr><td>Volatility (ann.)</td><td class="num">${fmtVol("before")}</td><td class="num">${fmtVol("middle")}</td><td class="num">${fmtVol("after")}</td></tr>
              <tr><td>Largest stock</td><td class="num">${d.stats.before.largest}%</td><td class="num">${d.stats.middle.largest}%</td><td class="num">${d.stats.after.largest}%</td></tr>
              <tr><td><strong>Health score</strong></td><td class="num"><strong>${fmtScore("before")}</strong></td><td class="num"><strong>${fmtScore("middle")}</strong></td><td class="num"><strong>${fmtScore("after")}</strong></td></tr>
              ${compareSub.map((k) => `<tr><td class="muted">${escapeHtml(k)}</td><td class="num">${d.before.subscores[k] ?? "n/a"}</td><td class="num">${d.middle.subscores[k] ?? "n/a"}</td><td class="num">${d.after.subscores[k] ?? "n/a"}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <p class="meta-foot">
        Source: ${escapeHtml(d.data_source)} adjusted prices as of ${escapeHtml(d.as_of)} · ETF constituents as of ${escapeHtml(d.etf_as_of)} · Benchmark proxy: ${escapeHtml(d.benchmark?.label || "NIFTYBEES.NS")}.
      </p>`;
  } else {
    out.innerHTML = `<div class="banner bad">${escapeHtml(fixRes.reason?.message || "Failed to load replay proof.")}</div>`;
  }

  if (!analyticsWrap) return;
  if (anaRes.status !== "fulfilled") {
    analyticsWrap.innerHTML = `<div class="banner warn">Advanced proof analytics unavailable: ${escapeHtml(anaRes.reason?.message || "Unknown error")}</div>`;
    return;
  }

  const a = anaRes.value;
  const bt = a.backtest;
  const btHtml = bt && bt.available
    ? `
      <p class="muted" style="margin-top:2px;font-size:0.8rem;">${escapeHtml(bt.window_note)}</p>
      ${renderBacktestSVG(bt.dates, [
        { label: "Current (static)", values: bt.before_index, color: "#fb7185", width: 2.2 },
        { label: "Walk-forward min-var", values: bt.after_index, color: "#10B981", width: 2.5 },
        { label: "Nifty 50 ETF (proxy)", values: bt.benchmark_index, color: "#D4D4D8", width: 1.6, dash: "3,3" },
      ])}
      <div style="overflow-x:auto;margin-top:12px;">
        <table>
          <thead>
            <tr>
              <th>Strategy (₹100 start)</th>
              <th class="num">Return</th>
              <th class="num">CAGR</th>
              <th class="num">Vol</th>
              <th class="num">Max DD</th>
              <th class="num">Sharpe</th>
              <th class="num">Sortino</th>
              <th class="num">Win %</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Current (static)</td>
              <td class="num">${bt.metrics.before.total_return}%</td>
              <td class="num">${bt.metrics.before.cagr}%</td>
              <td class="num">${bt.metrics.before.realized_vol}%</td>
              <td class="num">${bt.metrics.before.max_drawdown}%</td>
              <td class="num">${bt.metrics.before.sharpe}</td>
              <td class="num">${bt.metrics.before.sortino}</td>
              <td class="num">${bt.metrics.before.win_rate}%</td>
            </tr>
            <tr>
              <td><strong>Walk-forward min-var</strong></td>
              <td class="num"><strong>${bt.metrics.after.total_return}%</strong></td>
              <td class="num"><strong>${bt.metrics.after.cagr}%</strong></td>
              <td class="num"><strong>${bt.metrics.after.realized_vol}%</strong></td>
              <td class="num"><strong>${bt.metrics.after.max_drawdown}%</strong></td>
              <td class="num"><strong>${bt.metrics.after.sharpe}</strong></td>
              <td class="num"><strong>${bt.metrics.after.sortino}</strong></td>
              <td class="num"><strong>${bt.metrics.after.win_rate}%</strong></td>
            </tr>
            <tr>
              <td class="muted">Nifty 50 ETF (proxy)</td>
              <td class="num">${bt.metrics.benchmark.total_return}%</td>
              <td class="num">${bt.metrics.benchmark.cagr}%</td>
              <td class="num">${bt.metrics.benchmark.realized_vol}%</td>
              <td class="num">${bt.metrics.benchmark.max_drawdown}%</td>
              <td class="num">${bt.metrics.benchmark.sharpe}</td>
              <td class="num">${bt.metrics.benchmark.sortino}</td>
              <td class="num">${bt.metrics.benchmark.win_rate}%</td>
            </tr>
          </tbody>
        </table>
      </div>`
    : `<p class="muted">${escapeHtml(bt?.reason || "Walk-forward backtest unavailable.")}</p>`;

  const fr = a.frontier;
  const frHtml = fr && fr.available
    ? `<p class="muted" style="margin-top:2px;font-size:0.8rem;">${escapeHtml(fr.note)} (${fr.months} common months).</p>${renderFrontierSVG(fr)}`
    : `<p class="muted">${escapeHtml(fr?.reason || "Efficient frontier unavailable.")}</p>`;

  const ps = a.proof_suite;
  let extraProofHtml = "";
  if (ps && ps.available) {
    const bs = ps.bootstrap;
    const dg = ps.diagnostics;
    const rv = ps.rolling_vol;
    extraProofHtml = `
      <div class="bento-2">
        <div class="card">
          <h2>1,000-Scenario Bootstrap (12 Months)</h2>
          <p class="muted" style="margin-top:0;font-size:0.8rem;">Resampled from ${ps.months} real monthly returns (₹100 start). Hover bars for percentile detail.</p>
          ${renderBootstrapSVG(bs)}
          <div class="grid" style="margin-top:10px;">
            <div class="kpi risk-kpi">
              <div class="label">Loss Probability</div>
              <div class="value" style="font-size:1.25rem;">${bs.before.prob_loss}% → ${bs.after.prob_loss}%</div>
              <div class="sub">12-mo chance of ending &lt; ₹100</div>
            </div>
            <div class="kpi">
              <div class="label">Breaches Tolerance (−${bs.tolerance}%)</div>
              <div class="value" style="font-size:1.25rem;">${bs.before.prob_breach_tol}% → ${bs.after.prob_breach_tol}%</div>
              <div class="sub">Current vs min-var model</div>
            </div>
          </div>
        </div>

        <div class="card">
          <h2>Historical &amp; Crash Stress Matrix</h2>
          <p class="muted" style="margin-top:0;font-size:0.8rem;">Worst real periods plus hypothetical −20% and −35% equity shocks (gold modestly hedged).</p>
          ${renderStressBarsSVG(ps.scenarios)}
        </div>
      </div>

      <div class="bento-2">
        <div class="card">
          <h2>Rolling 12-Month Volatility Proof</h2>
          <p class="muted" style="margin-top:0;font-size:0.8rem;">Min-var model had lower volatility in <strong>${rv.lower_vol_months} of ${rv.total_months}</strong> rolling windows.</p>
          ${renderRollingVolSVG(rv)}
        </div>

        <div class="card">
          <h2>Diversification, Tail Risk &amp; 1/N Check</h2>
          <p class="muted" style="margin-top:0;font-size:0.8rem;">Benchmarking min-var against both your current mix and a naive equal-weight (1/N) portfolio.</p>
          <table>
            <thead>
              <tr><th>Metric</th><th class="num">Current</th><th class="num">Min-var</th><th class="num">1/N Equal</th></tr>
            </thead>
            <tbody>
              <tr><td>Ann. Volatility</td><td class="num">${dg.before.ann_vol}%</td><td class="num"><strong>${dg.after.ann_vol}%</strong></td><td class="num">${dg.equal_weight.ann_vol}%</td></tr>
              <tr><td>Ann. Return (mean)</td><td class="num">${dg.before.ann_ret}%</td><td class="num">${dg.after.ann_ret}%</td><td class="num">${dg.equal_weight.ann_ret}%</td></tr>
              <tr><td>Monthly VaR (95%)</td><td class="num">${dg.before.var95}%</td><td class="num"><strong>${dg.after.var95}%</strong></td><td class="num">${dg.equal_weight.var95}%</td></tr>
              <tr><td>CVaR / Exp. Shortfall</td><td class="num">${dg.before.cvar95}%</td><td class="num"><strong>${dg.after.cvar95}%</strong></td><td class="num">${dg.equal_weight.cvar95}%</td></tr>
              <tr><td>Diversification Ratio</td><td class="num">${dg.before.div_ratio ?? "—"}×</td><td class="num"><strong>${dg.after.div_ratio ?? "—"}×</strong></td><td class="num">${dg.equal_weight.div_ratio ?? "—"}×</td></tr>
              <tr><td>Effective Stocks (N<sub>eff</sub>)</td><td class="num">${dg.before.n_eff}</td><td class="num"><strong>${dg.after.n_eff}</strong></td><td class="num">${dg.equal_weight.n_eff}</td></tr>
            </tbody>
          </table>
          <p class="meta-foot" style="margin-top:10px;">${escapeHtml(ps.note)}${ps.excluded?.length ? ` Excluded (&lt;36m): ${escapeHtml(ps.excluded.join(", "))}.` : ""}</p>
        </div>
      </div>`;
  } else if (ps && ps.reason) {
    extraProofHtml = `<div class="banner info">${escapeHtml(ps.reason)}</div>`;
  }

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
    </div>
    ${extraProofHtml}`;
})();

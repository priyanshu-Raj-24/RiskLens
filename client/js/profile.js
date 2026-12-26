initShell("index.html");

const Q = [
  ["Your age?", "Over 60|51–60|41–50|30–40|Under 30"],
  ["When will you need this money (years)?", "Under 3|3 to under 5|5 to under 7|7 to under 10|10+"],
  ["Emergency fund (months of expenses)?", "Under 3|3 to under 6|6 to under 9|9 to under 12|12+"],
  ["How stable is your income?", "None|Irregular|Variable|Mostly stable|Very secure"],
  ["Share of income you save?", "0% or less|Under 10%|10 to under 20%|20 to under 30%|30%+"],
  ["Share of income going to EMIs?", "Over 50%|Over 35 to 50%|Over 20 to 35%|1 to 20%|None"],
  ["People who depend on your income?", "4+|3|2|1|None"],
  ["Your portfolio falls 20%. You...", "Sell all|Sell some|Wait|Hold calmly|Buy more"],
  ["Main goal?", "Protect money|Income|Balance|Growth|Maximum growth"],
  ["Largest one-year fall you accept?", "Under 5%|5 to under 15%|15 to under 25%|25 to under 35%|35%+"],
  ["Investing experience?", "None|Deposits only|Funds under 3 years|Funds or stocks 3–7 years|Over 7 years"],
  ["Preferred one-year range?", "+7 / 0%|+10 / −5%|+15 / −10%|+22 / −18%|+30 / −28%"],
  ["Share of savings you're comfortable holding in stocks?", "0%|Up to 25%|Up to 50%|Up to 75%|Above 75%"],
];

function renderSelect(i) {
  const [q, opts] = Q[i];
  return `
    <label><span class="q-num">${i + 1}</span>${escapeHtml(q)}
      <select name="q${i}" required>
        <option value="">Choose</option>
        ${opts.split("|").map((o, v) => `<option value="${v}">${escapeHtml(o)}</option>`).join("")}
      </select>
    </label>`;
}

document.getElementById("q-capacity").innerHTML = [0, 1, 2, 3, 4, 5, 6].map(renderSelect).join("");
document.getElementById("q-willingness").innerHTML = [7, 8, 9, 10, 11, 12].map(renderSelect).join("");

function renderProfileResult(p, cashVal) {
  const out = document.getElementById("result");
  const forcedBanner = p.forced_reasons && p.forced_reasons.length
    ? `<div class="banner info">Profile limited by: <strong>${escapeHtml(p.forced_reasons.join(", "))}</strong>.</div>`
    : "";
  const capBanner = p.cap_applied && p.cap_message
    ? `<div class="banner warn">${escapeHtml(p.cap_message)}</div>`
    : "";

  out.innerHTML = `
    <div class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div>
          <span class="badge good">Profile ready</span>
          <h2 style="margin:6px 0 2px;font-size:1.45rem;">${escapeHtml(p.profile)}</h2>
          <span class="muted" style="font-size:0.82rem;">Target equity ${p.target_equity}% (default ${p.profile_equity}%)</span>
        </div>
        ${renderScoreRingSVG(p.score, `${p.profile} Risk Score`, 112)}
      </div>

      ${forcedBanner}
      ${capBanner}

      <div class="dual-score">
        <div class="bar-row" data-tip="${escapeHtml(`Capacity score\nScore||${p.capacity}/100\n~Q1–Q7 financial ability to take risk`)}">
          <div class="bar-head"><span>Capacity (Q1–Q7)</span><strong>${p.capacity} / 100</strong></div>
          <div class="bar-track"><div class="bar-fill" style="width:${p.capacity}%;"></div></div>
        </div>
        <div class="bar-row" style="margin-bottom:0;" data-tip="${escapeHtml(`Willingness score\nScore||${p.willingness}/100\n~Q8–Q13 comfort with volatility`)}">
          <div class="bar-head"><span>Willingness (Q8–Q13)</span><strong>${p.willingness} / 100</strong></div>
          <div class="bar-track"><div class="bar-fill good" style="width:${p.willingness}%;"></div></div>
        </div>
      </div>

      <div class="grid" style="grid-template-columns:1fr 1fr;">
        <div class="kpi">
          <div class="label">Target equity</div>
          <div class="value" style="color:var(--primary);">${p.target_equity}%</div>
          <div class="sub">Profile default: ${p.profile_equity}%</div>
        </div>
        <div class="kpi">
          <div class="label">Fall tolerated</div>
          <div class="value">${p.tolerance}%</div>
          <div class="sub">1-year max loss</div>
        </div>
      </div>

      <div class="rl-snap-row" style="margin-top:12px;font-size:0.85rem;">
        <span>Emergency cash set aside</span><strong>${fmtINR(cashVal)}</strong>
      </div>

      <div class="actions" style="margin-top:16px;">
        <a class="btn" style="width:100%;" href="upload.html">Continue to Holdings →</a>
      </div>
    </div>`;
}

// Restore previous answers if present; otherwise preload pitch demo preset (Moderate)
const savedAnswers = loadJSON("answers");
const savedCash = sessionStorage.getItem("cash");
document.querySelectorAll("#quiz select").forEach((s, i) => {
  s.value = savedAnswers && savedAnswers[i] !== undefined ? String(savedAnswers[i]) : "2";
});
if (savedCash !== null) {
  document.getElementById("cash").value = savedCash;
}

const savedProfile = loadJSON("profile");
if (savedProfile) {
  renderProfileResult(savedProfile, Number(savedCash || 0));
}

document.getElementById("load-demo").addEventListener("click", () => {
  document.querySelectorAll("#quiz select").forEach((s) => (s.value = "2"));
  document.getElementById("cash").value = 50000;
});

document.getElementById("quiz").addEventListener("submit", async (e) => {
  e.preventDefault();
  const answers = Q.map((_, i) => Number(e.target[`q${i}`].value));
  const cashVal = Number(document.getElementById("cash").value);
  const out = document.getElementById("result");
  out.innerHTML = `<div class="card muted">Calculating profile...</div>`;

  try {
    const p = await apiFetch("/api/profile", { answers });
    const prev = loadJSON("profile");
    const prevCash = sessionStorage.getItem("cash");
    const changed = !prev || JSON.stringify(prev) !== JSON.stringify(p) || prevCash !== String(cashVal);
    if (changed) invalidateFrom("profile");
    sessionStorage.setItem("answers", JSON.stringify(answers));
    sessionStorage.setItem("profile", JSON.stringify(p));
    sessionStorage.setItem("cash", String(cashVal));
    refreshStepper("index.html");
    renderProfileResult(p, cashVal);
  } catch (err) {
    out.innerHTML = `<div class="banner bad">${escapeHtml(err.message)}</div>`;
  }
});

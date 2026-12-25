if (initShell("upload.html")) {
  const out = document.getElementById("result");
  const nextBtn = document.getElementById("next-btn");

  function renderPortfolio(data, label, isNew = false) {
    if (!data || (data.errors && data.errors.length) || !data.holdings || !data.holdings.length) {
      invalidateFrom("upload");
      nextBtn.classList.add("disabled");
      refreshStepper("upload.html");
      const errs = (data && data.errors && data.errors.length)
        ? data.errors
        : ["No valid holdings found in CSV."];
      out.innerHTML = `
        <div class="banner bad">
          <strong>Please fix these CSV row errors:</strong>
          <ul style="margin:6px 0 0;padding-left:20px;">
            ${errs.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}
          </ul>
        </div>`;
      return;
    }

    if (isNew) {
      const prev = loadJSON("portfolio");
      if (!prev || JSON.stringify(prev.holdings) !== JSON.stringify(data.holdings)) {
        invalidateFrom("health");
      }
    }
    sessionStorage.setItem("portfolio", JSON.stringify(data));
    nextBtn.classList.remove("disabled");
    refreshStepper("upload.html");

    const totals = { equity: 0, debt: 0, gold: 0, cash: 0 };
    for (const h of data.holdings) {
      totals[h.asset_class] = (totals[h.asset_class] || 0) + h.value;
    }
    const total = data.total || 1;

    out.innerHTML = `
      <div class="banner good">Loaded <strong>${data.holdings.length} holdings</strong>${label ? ` (${escapeHtml(label)})` : ""} — total <strong>${fmtINR(data.total)}</strong>.</div>
      <div class="grid" style="margin-bottom:14px;">
        ${["equity", "debt", "gold", "cash"].map((k) => `
          <div class="kpi">
            <div class="label">${k}</div>
            <div class="value">${fmtINR(totals[k])}</div>
            <div class="sub">${((totals[k] / total) * 100).toFixed(1)}% of portfolio</div>
          </div>`).join("")}
      </div>
      <div class="card">
        <h2 style="margin-top:0;">Holdings preview</h2>
        <table>
          <thead>
            <tr><th>Symbol</th><th>Asset class</th><th class="num">Value (₹)</th><th class="num">Share</th></tr>
          </thead>
          <tbody>
            ${data.holdings.map((h) => `
              <tr>
                <td>${escapeHtml(h.symbol || "—")}</td>
                <td style="text-transform:capitalize;">${escapeHtml(h.asset_class)}</td>
                <td class="num">${fmtINR(h.value)}</td>
                <td class="num">${((h.value / total) * 100).toFixed(1)}%</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`;
  }

  const existing = loadJSON("portfolio");
  if (hasPortfolio()) {
    renderPortfolio(existing, "previously uploaded", false);
  }

  document.getElementById("file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    out.innerHTML = `<div class="card muted">Validating CSV...</div>`;
    try {
      const data = await apiFetch("/api/upload", { csv: await file.text() });
      renderPortfolio(data, file.name, true);
    } catch (err) {
      invalidateFrom("upload");
      nextBtn.classList.add("disabled");
      refreshStepper("upload.html");
      out.innerHTML = `<div class="banner bad">${escapeHtml(err.message)}</div>`;
    }
  });

  document.getElementById("load-sample").addEventListener("click", async () => {
    out.innerHTML = `<div class="card muted">Loading sample portfolio...</div>`;
    try {
      const data = await apiFetch("/api/sample");
      renderPortfolio(data, "sample_portfolio.csv", true);
    } catch (err) {
      invalidateFrom("upload");
      nextBtn.classList.add("disabled");
      refreshStepper("upload.html");
      out.innerHTML = `<div class="banner bad">${escapeHtml(err.message)}</div>`;
    }
  });
}

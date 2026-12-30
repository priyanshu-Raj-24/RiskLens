if (initShell("upload.html")) {
  const out = document.getElementById("result");
  const nextBtn = document.getElementById("next-btn");
  const clearBtn = document.getElementById("clear-portfolio");
  const dataList = document.getElementById("universe-list");
  const symInput = document.getElementById("m-symbol");
  let universeSet = new Map();
  let savedOptionsHtml = "";

  // Fetch saved NSE universe for instant offline autocomplete
  fetch("/api/universe")
    .then((r) => (r.ok ? r.json() : null))
    .then((u) => {
      if (!u || !Array.isArray(u.symbols)) return;
      savedOptionsHtml = u.symbols
        .map((s) => `<option value="${escapeHtml(s.symbol)}">${escapeHtml(s.sector)} · ₹${s.price}</option>`)
        .join("");
      dataList.innerHTML = savedOptionsHtml;
      for (const s of u.symbols) universeSet.set(s.symbol, s);
    })
    .catch(() => {});

  // Live debounced search across all 2,669 NSE equity stocks
  let searchTimer = 0;
  let searchSeq = 0;
  if (symInput) {
    symInput.addEventListener("input", () => {
      const q = symInput.value.trim();
      clearTimeout(searchTimer);
      if (!q) {
        dataList.innerHTML = savedOptionsHtml;
        return;
      }
      searchTimer = setTimeout(() => {
        const mySeq = ++searchSeq;
        fetch(`/api/search?q=${encodeURIComponent(q)}&limit=20`)
          .then((r) => (r.ok ? r.json() : null))
          .then((res) => {
            if (mySeq !== searchSeq || !res || !Array.isArray(res.symbols)) return;
            dataList.innerHTML = res.symbols
              .map((s) => {
                const tag = s.source === "saved" ? `Saved · ${s.sector} · ₹${s.price}`
                  : s.source === "cached" ? `Cached · ${s.name || s.sector}`
                  : `NSE · ${s.name || "Fetch on add"}`;
                return `<option value="${escapeHtml(s.symbol)}">${escapeHtml(tag)}</option>`;
              })
              .join("");
          })
          .catch(() => {});
      }, 160);
    });
  }

  function renderPortfolio(data, label, isNew = false, highlightIdx = -1, extraBanner = "") {
    if (!data || (data.errors && data.errors.length) || !data.holdings || !data.holdings.length) {
      invalidateFrom("upload");
      nextBtn.classList.add("disabled");
      clearBtn.classList.add("hidden");
      refreshStepper("upload.html");
      const errs = (data && data.errors && data.errors.length)
        ? data.errors
        : ["No valid holdings found yet. Upload a CSV, load the sample, or add holdings manually."];
      out.innerHTML = `
        <div class="banner ${data && data.errors && data.errors.length ? "bad" : "info"}">
          <strong>${data && data.errors && data.errors.length ? "Please fix these CSV row errors:" : "No holdings loaded"}</strong>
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
    clearBtn.classList.remove("hidden");
    refreshStepper("upload.html");

    const totals = { equity: 0, debt: 0, gold: 0, cash: 0 };
    for (const h of data.holdings) {
      totals[h.asset_class] = (totals[h.asset_class] || 0) + h.value;
    }
    const total = data.total || 1;

    out.innerHTML = `
      ${extraBanner}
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
        <h2 style="margin-top:0;">Holdings preview (editable)</h2>
        <table>
          <thead>
            <tr><th>Symbol</th><th>Asset class</th><th class="num">Value (₹)</th><th class="num">Share</th><th class="num">Action</th></tr>
          </thead>
          <tbody>
            ${data.holdings.map((h, i) => `
              <tr${i === highlightIdx ? ' style="background:rgba(20,184,166,0.14);"' : ""}>
                <td><strong>${escapeHtml(h.symbol || "—")}</strong>${i === highlightIdx ? ' <span class="badge good" style="margin-left:6px;font-size:0.65rem;">Just added</span>' : ""}</td>
                <td><span class="badge ${escapeHtml(h.asset_class)}">${escapeHtml(h.asset_class)}</span></td>
                <td class="num">${fmtINR(h.value)}</td>
                <td class="num">${((h.value / total) * 100).toFixed(1)}%</td>
                <td class="num"><button type="button" class="danger" data-del="${i}">Remove</button></td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`;

    out.querySelectorAll("[data-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.del);
        const cur = loadJSON("portfolio");
        if (!cur) return;
        const nextRows = cur.holdings.filter((_, i) => i !== idx);
        if (!nextRows.length) {
          renderPortfolio(null, "", true);
          return;
        }
        renderPortfolio({
          holdings: nextRows,
          errors: [],
          total: nextRows.reduce((s, x) => s + x.value, 0),
        }, "edited", true);
      });
    });
  }

  if (hasPortfolio()) {
    renderPortfolio(loadJSON("portfolio"), "previously loaded", false);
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
      clearBtn.classList.add("hidden");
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
      clearBtn.classList.add("hidden");
      refreshStepper("upload.html");
      out.innerHTML = `<div class="banner bad">${escapeHtml(err.message)}</div>`;
    }
  });

  clearBtn.addEventListener("click", () => {
    renderPortfolio(null, "", true);
  });

  document.getElementById("manual-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    let sym = document.getElementById("m-symbol").value.trim().toUpperCase();
    const kind = document.getElementById("m-class").value;
    const val = Number(document.getElementById("m-value").value);
    if (!Number.isFinite(val) || val <= 0) return;

    let extraBanner = "";
    if (kind === "equity") {
      if (!sym) {
        out.innerHTML = `<div class="banner bad">Enter a valid NSE symbol (e.g. HDFCBANK.NS or ZOMATO) for equity.</div>`;
        return;
      }
      if (!sym.endsWith(".NS") && !sym.endsWith(".BO")) {
        sym = `${sym}.NS`;
      }
      if (sym === "GOLDBEES.NS") {
        out.innerHTML = `<div class="banner bad">Select asset class Gold for GOLDBEES.NS.</div>`;
        return;
      }
      // On-demand fetch & cache only if not already in the base saved list
      if (!universeSet.has(sym)) {
        out.innerHTML = `<div class="card muted">Looking up &amp; caching ${escapeHtml(sym)}...</div>`;
        try {
          const info = await apiFetch("/api/stock/ensure", { symbol: sym });
          sym = info.symbol;
          const warnTxt = info.warnings && info.warnings.length ? ` Note: ${info.warnings.join(" ")}` : "";
          extraBanner = `<div class="banner ${info.warnings && info.warnings.length ? "warn" : "info"}">Loaded <strong>${escapeHtml(sym)}</strong> (${escapeHtml(info.source)}, ${escapeHtml(info.sector)}, ${info.months} months)${escapeHtml(warnTxt)}</div>`;
        } catch (err) {
          out.innerHTML = `<div class="banner bad">${escapeHtml(err.message)}</div>`;
          return;
        }
      }
    }

    const cur = loadJSON("portfolio");
    const rows = cur && Array.isArray(cur.holdings) ? [...cur.holdings] : [];
    const roundedVal = Math.round(val * 100) / 100;
    // Place newly added holding at the top so it is immediately visible
    rows.unshift({ symbol: sym, asset_class: kind, value: roundedVal });
    if (!extraBanner) {
      extraBanner = `<div class="banner info">Added <strong>${escapeHtml(sym || kind.toUpperCase())}</strong> (${escapeHtml(kind)}) — <strong>${fmtINR(roundedVal)}</strong>.</div>`;
    }
    renderPortfolio({
      holdings: rows,
      errors: [],
      total: rows.reduce((s, x) => s + x.value, 0),
    }, "manual entry", true, 0, extraBanner);
    document.getElementById("m-symbol").value = "";
    document.getElementById("m-value").value = "";
    dataList.innerHTML = savedOptionsHtml;
    out.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

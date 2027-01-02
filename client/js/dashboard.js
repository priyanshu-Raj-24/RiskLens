(() => {
  "use strict";

  // Real bundled NSE series extracted from engine/data/monthly_prices.csv & march_2020.csv
  const DATA = {
    dates: ["2021-11","2022-01","2022-03","2022-05","2022-07","2022-09","2022-11","2023-01","2023-03","2023-05","2023-07","2023-09","2023-11","2024-01","2024-03","2024-05","2024-07","2024-09","2024-11","2025-01","2025-03","2025-05","2025-07","2025-09","2025-11","2026-01","2026-03","2026-05","2026-07","2026-09","2026-11"],
    niftyGrowth: [100,102.1,102.8,97.9,101.5,101.7,111.4,105.3,103.4,110.9,118.4,118,120.9,130.8,134.4,136.7,151.2,157,146.9,143.2,143.3,151.3,152,151.1,161.4,156.1,138,145.8,151,140.7,161.2],
    goldGrowth: [100,99.4,106.3,105.9,106.1,104,108.6,117.2,123,123.2,122,118.7,128,128.5,136.4,147.7,141.4,153.1,154.9,166.4,178.7,191.5,198,230.9,252,315.9,292,309.9,282.1,292.9,246.7],
    sampleGrowth: [100,108.5,106,103.8,110.9,112.6,124.9,119.9,120.1,128.4,135,133.3,133.2,138.8,147,152.3,164.2,168.8,166.6,159.4,163.4,171.7,171.2,170.8,182.1,178.1,157.8,163,172.4,161.6,192.5],
    balGrowth: [100,101.3,103.4,100.9,103.2,103.1,109.7,108.4,108.7,113.2,117.4,116.8,120.6,126.5,130.4,134.2,141.2,147.1,142.2,142.8,145.7,153,155,161.4,171.7,181.9,167.5,175.8,173.5,170.3,172.7],
    mDates: ["01-01","01-06","01-09","01-14","01-17","01-22","01-27","01-30","02-04","02-07","02-12","02-17","02-20","02-26","03-02","03-05","03-11","03-16","03-19","03-24","03-27","03-31"],
    mNifty: [0,-1.6,-0.1,0,0,-2,-1.9,-2.6,-3.4,-2.3,-1.5,-2.6,-2.2,-5.5,-9.8,-8.7,-15.2,-22,-31.8,-35.2,-30.4,-29.9],
    mBankHeavy: [0,-2.1,0,0,-0.7,-2.7,-2.4,-3,-4,-2.6,-2,-3.5,-2.9,-5.4,-9.2,-9.1,-15,-24.2,-30.8,-37.8,-31.6,-32.5],
    mBalanced: [0,0,0,0,0,-0.8,-0.4,-0.7,-1.3,-0.6,-0.2,-0.6,0,-1.2,-3.6,-2.5,-5.6,-10.5,-15.6,-16.6,-13.2,-12.9],
    ticker: [
      { sym: "NIFTYBEES", sec: "ETF", price: 296.04, chg: 12.61, spark: [263,263.2,278,279.3,277.5,296.5,286.7,253.4,267.8,277.4,258.5,296] },
      { sym: "JUNIORBEES", sec: "ETF", price: 793.39, chg: 8.55, spark: [676.9,672.1,714.9,719.8,729.9,744.1,729.6,651.9,767.9,795.7,756.3,793.4] },
      { sym: "GOLDBEES", sec: "Gold", price: 102.42, chg: -11.12, spark: [69.1,74.2,79.5,82.2,95.8,104.6,131.1,121.2,128.6,117.1,121.6,102.4] },
      { sym: "HDFCBANK", sec: "Bank", price: 874.3, chg: 26.2, spark: [824.4,887.2,943.9,992.7,935.5,991.2,914.1,719.6,732.4,748.2,708.7,874.3] },
      { sym: "ICICIBANK", sec: "Bank", price: 1685.1, chg: 20.54, spark: [1232.8,1326.8,1422.7,1457.8,1336.7,1377.2,1343.7,1195.8,1245.9,1423.4,1321.7,1685.1] },
      { sym: "SBIN", sec: "Bank", price: 1164.5, chg: 21.07, spark: [744.3,742.9,797.9,782.4,857,961.7,1058.1,962.1,964.4,1027.4,959.5,1164.5] },
      { sym: "AXISBANK", sec: "Bank", price: 1391, chg: 14.3, spark: [984.5,1100.2,1190.3,1067.6,1130.7,1278.7,1369.3,1160.4,1285.6,1229.5,1226,1391] },
      { sym: "RELIANCE", sec: "Energy", price: 1383.4, chg: 18.76, spark: [1254.3,1264.2,1408.7,1378.3,1357.7,1560.3,1389,1337.7,1315.1,1307.8,1187,1383.4] },
      { sym: "TCS", sec: "IT", price: 2600.2, chg: 3.9, spark: [3879.8,3402.2,3267.5,2900.3,2758.6,3007.7,3049.1,2302.4,2234.7,2353.1,2039.8,2600.2] },
      { sym: "INFY", sec: "IT", price: 1184.4, chg: 2.24, spark: [1747.1,1459.8,1472.8,1422.2,1358.9,1492.9,1570.3,1196.7,1110.9,1104.8,971.8,1184.4] },
      { sym: "SUNPHARMA", sec: "Pharma", price: 1970, chg: 10.82, spark: [1712.2,1713.4,1657,1691.3,1579.9,1815,1580.9,1752.6,1794.5,1990.5,1816.6,1970] },
      { sym: "ITC", sec: "FMCG", price: 310.55, chg: 16.92, spark: [412.5,383.6,398.6,392.8,382.9,385.5,307.2,280.1,286.9,281,262.8,310.5] },
      { sym: "MARUTI", sec: "Auto", price: 13880, chg: 21.79, spark: [12057.7,11285.4,12065.9,12349,15869.6,15741.9,14453.8,12183.6,12996.5,14092.5,11967,13880] },
      { sym: "LT", sec: "Infra", price: 4200, chg: 8.48, spark: [3500.2,3426.6,3605.9,3601.3,3623.6,4030.2,3894.3,3470.2,4076.5,3938.9,3760,4200] },
      { sym: "BHARTIARTL", sec: "Telecom", price: 2146.3, chg: 8.75, spark: [1592.8,1697.7,1817.9,1890.5,1855.1,2075.5,1944.2,1760.2,1806.3,1972,1757,2146.3] },
      { sym: "TITAN", sec: "Consumer", price: 4715, chg: 6.28, spark: [3468.4,3044.2,3532.7,3336.4,3356,3894.9,3964.4,3938.5,4061.6,4875.2,4587,4715] },
    ],
  };

  const escapeHtml = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  const fmtINR = (v) => `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: v >= 1000 ? 0 : 2 })}`;

  // Synced theme toggle: Carbon & Emerald (dark) <-> Warm Stone & Forest (light)
  const themeBtn = document.getElementById("theme-toggle");
  const themeLabel = document.getElementById("theme-label");
  const applyDashTheme = (mode) => {
    const isLight = mode === "light";
    document.documentElement.setAttribute("data-theme", isLight ? "light" : "dark");
    if (themeLabel) themeLabel.textContent = isLight ? "Carbon Dark" : "Warm Stone";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", isLight ? "#FAF9F6" : "#09090B");
    localStorage.setItem("rl-theme", isLight ? "light" : "dark");
  };
  applyDashTheme(localStorage.getItem("rl-theme") || "light");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
      applyDashTheme(next);
    });
  }

  /* =====================================================================
     1. VISIBLE MOVING CURSOR SYSTEM (Desktop only — zero cost on Android/iOS)
     ===================================================================== */
  const isFinePointer = window.matchMedia && window.matchMedia("(pointer: fine) and (hover: hover)").matches;
  const prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isSmallScreen = window.innerWidth <= 780;

  const dot = document.getElementById("cursor-dot");
  const ring = document.getElementById("cursor-ring");
  const tag = document.getElementById("cursor-tag");
  const trailCanvas = document.getElementById("cursor-trail-canvas");
  const trailCtx = isFinePointer && trailCanvas ? trailCanvas.getContext("2d") : null;
  const fxToggle = document.getElementById("fx-toggle");
  const fxLabel = document.getElementById("fx-label");
  const fxDot = document.getElementById("fx-dot");

  let fxEnabled = isFinePointer && !prefersReduced;
  let pageVisible = !document.hidden;
  let mouseX = window.innerWidth * 0.5;
  let mouseY = window.innerHeight * 0.35;
  let ringX = mouseX;
  let ringY = mouseY;
  let hasMoved = false;
  let cursorRaf = 0;

  if (fxEnabled) {
    document.body.classList.add("cursor-fx-on");
  } else {
    document.body.classList.add("cursor-fx-off");
    if (fxLabel) fxLabel.textContent = "Cursor FX: OFF";
    if (fxDot) {
      fxDot.style.background = "#71717A";
      fxDot.style.boxShadow = "none";
    }
  }

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, isSmallScreen ? 1.25 : 1.75);
    if (trailCtx && trailCanvas) {
      trailCanvas.width = Math.round(window.innerWidth * dpr);
      trailCanvas.height = Math.round(window.innerHeight * dpr);
      trailCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const bgCanvasEl = document.getElementById("bg-canvas");
    if (bgCanvasEl) {
      const ctx = bgCanvasEl.getContext("2d");
      bgCanvasEl.width = Math.round(window.innerWidth * dpr);
      bgCanvasEl.height = Math.round(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  resizeCanvases();
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resizeCanvases();
      cacheSectionOffsets();
    }, 120);
  }, { passive: true });

  const startCursorLoop = () => {
    if (!cursorRaf && fxEnabled && pageVisible) {
      cursorRaf = requestAnimationFrame(animateCursor);
    }
  };

  if (fxToggle && isFinePointer) {
    fxToggle.addEventListener("click", () => {
      fxEnabled = !fxEnabled;
      document.body.classList.toggle("cursor-fx-on", fxEnabled);
      document.body.classList.toggle("cursor-fx-off", !fxEnabled);
      fxLabel.textContent = fxEnabled ? "Cursor FX: ON" : "Cursor FX: OFF";
      fxDot.style.background = fxEnabled ? "#34d399" : "#71717A";
      fxDot.style.boxShadow = fxEnabled ? "0 0 10px rgba(52,211,153,0.9)" : "none";
      if (fxEnabled) startCursorLoop();
      else if (trailCtx) trailCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    });
  }

  const ripples = [];
  const ribbon = [];
  let coreAngle = 45;

  const isLightMode = () => document.documentElement.getAttribute("data-theme") === "light";

  if (isFinePointer) {
    document.addEventListener("pointermove", (e) => {
      const dx = e.clientX - mouseX;
      const dy = e.clientY - mouseY;
      mouseX = e.clientX;
      mouseY = e.clientY;
      hasMoved = true;

      if (fxEnabled) {
        document.documentElement.style.setProperty("--mx", `${mouseX}px`);
        document.documentElement.style.setProperty("--my", `${mouseY}px`);
        if (Math.hypot(dx, dy) > 1.2) {
          ribbon.push({ x: mouseX, y: mouseY, life: 1 });
          if (ribbon.length > 22) ribbon.shift();
        }
        if (dot) dot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%) rotate(${coreAngle}deg)`;
        startCursorLoop();
      }

      const card = e.target?.closest?.(".surface");
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--cx", `${mouseX - r.left}px`);
        card.style.setProperty("--cy", `${mouseY - r.top}px`);
      }

      if (fxEnabled) {
        const interactive = e.target?.closest?.("a, button, input, [data-cursor]");
        const labelEl = e.target?.closest?.("[data-cursor]");
        coreAngle = interactive ? 0 : 45;
        ring?.classList.toggle("is-hover", Boolean(interactive));
        dot?.classList.toggle("is-hover", Boolean(interactive));
        if (dot) dot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%) rotate(${coreAngle}deg)`;
        if (tag) {
          if (labelEl) {
            tag.textContent = labelEl.getAttribute("data-cursor");
            tag.classList.add("visible");
          } else {
            tag.classList.remove("visible");
          }
        }
      }
    }, { passive: true });

    document.addEventListener("pointerdown", (e) => {
      ring?.classList.add("is-down");
      if (fxEnabled) {
        ripples.push({ x: e.clientX, y: e.clientY, r: 8, life: 1 });
        startCursorLoop();
      }
    }, { passive: true });
    document.addEventListener("pointerup", () => ring?.classList.remove("is-down"), { passive: true });
  }

  function animateCursor() {
    cursorRaf = 0;
    if (!fxEnabled || !pageVisible) return;

    const dx = mouseX - ringX;
    const dy = mouseY - ringY;
    ringX += dx * 0.2;
    ringY += dy * 0.2;
    if (ring) ring.style.transform = `translate3d(${ringX.toFixed(1)}px, ${ringY.toFixed(1)}px, 0) translate(-50%, -50%)`;
    if (tag && hasMoved) tag.style.transform = `translate3d(${(ringX + 24).toFixed(1)}px, ${(ringY + 20).toFixed(1)}px, 0)`;

    let active = Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2;
    const light = isLightMode();
    const trailRGB = light ? "20, 83, 45" : "16, 185, 129";
    const rippleRGB = light ? "180, 83, 9" : "234, 179, 8";

    if (trailCtx) {
      trailCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      // Silky tapered ink ribbon trail
      if (ribbon.length > 1) {
        active = true;
        trailCtx.lineCap = "round";
        trailCtx.lineJoin = "round";
        for (let i = 1; i < ribbon.length; i++) {
          const p0 = ribbon[i - 1];
          const p1 = ribbon[i];
          const frac = i / ribbon.length;
          trailCtx.strokeStyle = `rgba(${trailRGB}, ${(frac * p1.life * (light ? 0.36 : 0.55)).toFixed(3)})`;
          trailCtx.lineWidth = Math.max(0.6, frac * 3.2 * p1.life);
          trailCtx.beginPath();
          trailCtx.moveTo(p0.x, p0.y);
          trailCtx.lineTo(p1.x, p1.y);
          trailCtx.stroke();
        }
        for (let i = ribbon.length - 1; i >= 0; i--) {
          ribbon[i].life -= 0.055;
          if (ribbon[i].life <= 0) ribbon.splice(i, 1);
        }
      }

      // Tactile expanding click ripples
      if (ripples.length) {
        active = true;
        for (let i = ripples.length - 1; i >= 0; i--) {
          const rp = ripples[i];
          rp.r += 2.2;
          rp.life -= 0.045;
          if (rp.life <= 0) {
            ripples.splice(i, 1);
            continue;
          }
          trailCtx.strokeStyle = `rgba(${rippleRGB}, ${(rp.life * 0.65).toFixed(3)})`;
          trailCtx.lineWidth = 1.6;
          trailCtx.beginPath();
          trailCtx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          trailCtx.stroke();
        }
      }
    }

    if (active) cursorRaf = requestAnimationFrame(animateCursor);
  }
  if (fxEnabled) startCursorLoop();

  /* =====================================================================
     2. AMBIENT MOVING STOCKS / CANDLESTICKS / CORRELATION NETWORK CANVAS
     ===================================================================== */
  const bgCanvas = document.getElementById("bg-canvas");
  const bgCtx = bgCanvas ? bgCanvas.getContext("2d") : null;
  const nodeCount = isSmallScreen ? 10 : 20;
  const candleCount = isSmallScreen ? 9 : 16;

  const nodes = Array.from({ length: nodeCount }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    vx: (Math.random() - 0.5) * 0.34,
    vy: (Math.random() - 0.5) * 0.28,
    r: 1.7 + Math.random() * 2,
    color: Math.random() > 0.35 ? "#10B981" : "#EAB308",
  }));

  const candles = Array.from({ length: candleCount }, (_, i) => ({
    x: (window.innerWidth / candleCount) * i + Math.random() * 20,
    y: window.innerHeight * (0.22 + Math.random() * 0.65),
    h: 18 + Math.random() * 44,
    w: 7 + Math.random() * 5,
    wick: 10 + Math.random() * 22,
    bull: Math.random() > 0.42,
    speed: 0.22 + Math.random() * 0.36,
    alpha: 0.055 + Math.random() * 0.075,
  }));

  let bgRaf = 0;
  function animateBackground() {
    bgRaf = 0;
    if (!bgCtx || !pageVisible || prefersReduced) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    bgCtx.clearRect(0, 0, W, H);

    const px = isFinePointer ? ((mouseX / W) - 0.5) * 14 : 0;
    const py = isFinePointer ? ((mouseY / H) - 0.5) * 10 : 0;

    for (const c of candles) {
      c.x -= c.speed;
      if (c.x < -30) {
        c.x = W + 30;
        c.y = H * (0.2 + Math.random() * 0.68);
      }
      const cx = c.x - px * 0.5;
      const cy = c.y - py * 0.5;
      const col = c.bull ? `rgba(52,211,153,${c.alpha})` : `rgba(251,113,133,${c.alpha * 0.88})`;
      bgCtx.strokeStyle = col;
      bgCtx.fillStyle = col;
      bgCtx.lineWidth = 1.3;
      bgCtx.beginPath();
      bgCtx.moveTo(cx + c.w / 2, cy - c.wick * 0.5);
      bgCtx.lineTo(cx + c.w / 2, cy + c.h + c.wick * 0.5);
      bgCtx.stroke();
      bgCtx.fillRect(cx, cy, c.w, c.h);
    }

    for (const n of nodes) {
      n.x += n.vx;
      n.y += n.vy;
      if (n.x < 0 || n.x > W) n.vx *= -1;
      if (n.y < 0 || n.y > H) n.vy *= -1;
    }

    const linkDist = isSmallScreen ? 120 : 145;
    bgCtx.lineWidth = 1;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < linkDist * linkDist) {
          const d = Math.sqrt(dSq);
          bgCtx.strokeStyle = `rgba(234, 179, 8,${(1 - d / linkDist) * 0.13})`;
          bgCtx.beginPath();
          bgCtx.moveTo(a.x + px * 0.3, a.y + py * 0.3);
          bgCtx.lineTo(b.x + px * 0.3, b.y + py * 0.3);
          bgCtx.stroke();
        }
      }
      if (fxEnabled) {
        const dm = Math.hypot(a.x - mouseX, a.y - mouseY);
        if (dm < 165) {
          bgCtx.strokeStyle = `rgba(52, 211, 153,${(1 - dm / 165) * 0.3})`;
          bgCtx.beginPath();
          bgCtx.moveTo(a.x, a.y);
          bgCtx.lineTo(mouseX, mouseY);
          bgCtx.stroke();
        }
      }
      bgCtx.fillStyle = a.color;
      bgCtx.globalAlpha = 0.42;
      bgCtx.beginPath();
      bgCtx.arc(a.x + px * 0.3, a.y + py * 0.3, a.r, 0, Math.PI * 2);
      bgCtx.fill();
    }
    bgCtx.globalAlpha = 1;

    bgRaf = requestAnimationFrame(animateBackground);
  }
  if (!prefersReduced) bgRaf = requestAnimationFrame(animateBackground);

  /* =====================================================================
     3. LIVE OSCILLATING VOLATILITY PULSE WAVE (Pauses when off-screen!)
     ===================================================================== */
  const volCanvas = document.getElementById("vol-wave-canvas");
  let volVisible = true;
  let volRaf = 0;
  let volPhase = 0;

  function drawVolWave() {
    volRaf = 0;
    if (!volCanvas || !volVisible || !pageVisible || prefersReduced) return;
    const vCtx = volCanvas.getContext("2d");
    const W = volCanvas.width;
    const H = volCanvas.height;
    vCtx.clearRect(0, 0, W, H);
    volPhase += 0.04;

    const drawCurve = (color, amp, freq, shift, fillAlpha) => {
      vCtx.beginPath();
      for (let x = 0; x <= W; x += 4) {
        const env = 0.55 + 0.45 * Math.sin(x * 0.015 - volPhase * 0.6);
        const y = H * 0.52 + Math.sin(x * freq + volPhase + shift) * amp * env + Math.cos(x * freq * 1.9 - volPhase * 1.2) * (amp * 0.3);
        if (x === 0) vCtx.moveTo(x, y);
        else vCtx.lineTo(x, y);
      }
      vCtx.strokeStyle = color;
      vCtx.lineWidth = 2;
      vCtx.stroke();
      if (fillAlpha) {
        vCtx.lineTo(W, H);
        vCtx.lineTo(0, H);
        vCtx.closePath();
        const g = vCtx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, fillAlpha);
        g.addColorStop(1, "rgba(16, 185, 129,0)");
        vCtx.fillStyle = g;
        vCtx.fill();
      }
    };

    drawCurve("rgba(251,113,133,0.55)", 17, 0.032, 1.4, null);
    drawCurve("#10B981", 11, 0.026, 0, "rgba(16, 185, 129,0.22)");
    volRaf = requestAnimationFrame(drawVolWave);
  }

  if (volCanvas) {
    if (prefersReduced) {
      volVisible = true;
      drawVolWave();
    } else if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        volVisible = entries[0].isIntersecting;
        if (volVisible && !volRaf && pageVisible) volRaf = requestAnimationFrame(drawVolWave);
      }).observe(volCanvas);
    } else {
      volRaf = requestAnimationFrame(drawVolWave);
    }
  }

  // Pause marquee animation when off-screen to save mobile battery & GPU
  const marqueeBand = document.querySelector(".marquee-band");
  if (marqueeBand && "IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      marqueeBand.classList.toggle("is-paused", !entries[0].isIntersecting);
    }).observe(marqueeBand);
  }

  // Pause all rAF loops when browser tab is hidden (Android/iOS backgrounding)
  document.addEventListener("visibilitychange", () => {
    pageVisible = !document.hidden;
    if (pageVisible) {
      startCursorLoop();
      if (!bgRaf && !prefersReduced) bgRaf = requestAnimationFrame(animateBackground);
      if (!volRaf && volVisible && !prefersReduced) volRaf = requestAnimationFrame(drawVolWave);
    }
  });

  /* =====================================================================
     4. INTERACTIVE TOOLTIP & TIMESERIES CHART RENDERER
     ===================================================================== */
  const tooltip = document.getElementById("dash-tooltip");
  const CHARTS = new Map();

  function showTip(e, title, rows) {
    if (!tooltip) return;
    tooltip.innerHTML = `<div class="tt-head">${escapeHtml(title)}</div>` +
      rows.map(([k, v, c]) => `<div class="tt-line"><span>${escapeHtml(k)}</span><strong style="${c ? `color:${c}` : ""}">${escapeHtml(v)}</strong></div>`).join("");
    tooltip.classList.remove("hidden");
    const pad = 16;
    const w = tooltip.offsetWidth || 200;
    const h = tooltip.offsetHeight || 90;
    const left = e.clientX + pad + w > window.innerWidth - 10 ? e.clientX - w - pad : e.clientX + pad;
    const top = e.clientY + pad + h > window.innerHeight - 10 ? e.clientY - h - pad : e.clientY + pad;
    tooltip.style.left = `${Math.max(8, left)}px`;
    tooltip.style.top = `${Math.max(8, top)}px`;
  }

  function hideTip() {
    if (tooltip) tooltip.classList.add("hidden");
  }

  function renderSparkSVG(vals, color, w = 68, h = 24) {
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`).join(" ");
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }

  function renderLineChart(containerId, cfg) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const W = cfg.W || 620, H = cfg.H || 235;
    const P = cfg.P || { t: 16, r: 16, b: 28, l: 48 };
    const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const allVals = cfg.series.flatMap((s) => s.values);
    const minY = cfg.minY !== undefined ? cfg.minY : Math.floor(Math.min(...allVals) * 0.94);
    const maxY = cfg.maxY !== undefined ? cfg.maxY : Math.ceil(Math.max(...allVals) * 1.04);
    const n = cfg.labels.length;
    const x = (i) => P.l + (i / Math.max(1, n - 1)) * iw;
    const y = (v) => P.t + ih - ((v - minY) / (maxY - minY || 1)) * ih;

    let grid = "";
    for (let i = 0; i <= 4; i++) {
      const val = minY + ((maxY - minY) / 4) * i;
      const yy = y(val);
      grid += `<line x1="${P.l}" y1="${yy.toFixed(1)}" x2="${W - P.r}" y2="${yy.toFixed(1)}" stroke="rgba(39, 39, 42,0.55)" stroke-width="1"/>`;
      grid += `<text x="${P.l - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#A1A1AA">${cfg.yFmt(val)}</text>`;
    }

    const xTicks = [0, Math.floor((n - 1) / 2), n - 1].map((idx) =>
      `<text x="${x(idx).toFixed(1)}" y="${H - 8}" text-anchor="${idx === 0 ? "start" : idx === n - 1 ? "end" : "middle"}" font-size="10.5" fill="#A1A1AA">${escapeHtml(cfg.labels[idx])}</text>`
    ).join("");

    const areaDef = cfg.areaSeriesIndex !== undefined ? (() => {
      const s = cfg.series[cfg.areaSeriesIndex];
      const d = s.values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
      const gradId = `${containerId}-grad`;
      return `
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${s.color}" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="${s.color}" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        <path d="${d} L${x(n - 1).toFixed(1)},${(P.t + ih).toFixed(1)} L${x(0).toFixed(1)},${(P.t + ih).toFixed(1)} Z" fill="url(#${gradId})"/>`;
    })() : "";

    const paths = cfg.series.map((s) => {
      const d = s.values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
      return `<path class="draw-line" style="--len:1600" d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.3}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }).join("");

    const dots = cfg.series.map((s) =>
      `<circle class="snap-dot" r="4.8" fill="${s.color}" stroke="#09090B" stroke-width="2" visibility="hidden"/>`
    ).join("");

    el.innerHTML = `
      <svg class="dash-svg" viewBox="0 0 ${W} ${H}" data-dchart="${containerId}" role="img" aria-label="${escapeHtml(cfg.ariaLabel || "Portfolio chart")}">
        ${areaDef}${grid}${paths}${xTicks}
        <line class="cross-line" y1="${P.t}" y2="${P.t + ih}" stroke="#A1A1AA" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/>
        ${dots}
        <rect x="${P.l}" y="${P.t}" width="${iw}" height="${ih}" fill="transparent"/>
      </svg>`;

    CHARTS.set(containerId, { ...cfg, W, H, P, iw, xFn: x, yFn: y });
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-drawn")));
  }

  document.addEventListener("pointermove", (e) => {
    const svg = e.target && e.target.closest ? e.target.closest("svg[data-dchart]") : null;
    if (!svg) {
      document.querySelectorAll("svg[data-dchart]").forEach((s) => {
        const cl = s.querySelector(".cross-line");
        if (cl) cl.setAttribute("visibility", "hidden");
        s.querySelectorAll(".snap-dot").forEach((d) => d.setAttribute("visibility", "hidden"));
      });
      hideTip();
      return;
    }
    const cfg = CHARTS.get(svg.getAttribute("data-dchart"));
    if (!cfg) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * cfg.W;
    const frac = Math.max(0, Math.min(1, (sx - cfg.P.l) / cfg.iw));
    const idx = Math.round(frac * (cfg.labels.length - 1));
    const cx = cfg.xFn(idx);

    const cl = svg.querySelector(".cross-line");
    if (cl) {
      cl.setAttribute("x1", cx.toFixed(1));
      cl.setAttribute("x2", cx.toFixed(1));
      cl.setAttribute("visibility", "visible");
    }
    const dots = svg.querySelectorAll(".snap-dot");
    const rows = cfg.series.map((s, si) => {
      const val = s.values[idx];
      if (dots[si]) {
        dots[si].setAttribute("cx", cx.toFixed(1));
        dots[si].setAttribute("cy", cfg.yFn(val).toFixed(1));
        dots[si].setAttribute("visibility", "visible");
      }
      return [s.label, cfg.vFmt(val), s.color];
    });
    showTip(e, `${cfg.tipPrefix || ""}${cfg.labels[idx]}`, rows);
  });

  /* =====================================================================
     5. HERO GROWTH CHART + RANGE SWITCHER + MIX BARS
     ===================================================================== */
  function renderHeroGrowth(range = "ALL") {
    const takeMap = { ALL: DATA.dates.length, "3Y": 19, "1Y": 7 };
    const take = takeMap[range] || DATA.dates.length;
    const start = Math.max(0, DATA.dates.length - take);
    const rebase = (arr) => {
      const sl = arr.slice(start);
      const b = sl[0] || 100;
      return sl.map((v) => Number(((v / b) * 100).toFixed(1)));
    };
    const wrap = document.getElementById("hero-growth-chart");
    if (wrap) wrap.classList.remove("is-drawn");

    renderLineChart("hero-growth-chart", {
      W: 640, H: 235,
      labels: DATA.dates.slice(start),
      areaSeriesIndex: 0,
      series: [
        { label: "Balanced 55/20/25", values: rebase(DATA.balGrowth), color: "#10B981", width: 2.8 },
        { label: "Bank-Heavy Sample", values: rebase(DATA.sampleGrowth), color: "#fb7185", width: 2 },
        { label: "Nifty 50 ETF", values: rebase(DATA.niftyGrowth), color: "#D4D4D8", width: 2 },
        { label: "Gold ETF", values: rebase(DATA.goldGrowth), color: "#EAB308", width: 1.9 },
      ],
      yFmt: (v) => `₹${v.toFixed(0)}`,
      vFmt: (v) => `₹${v.toFixed(1)}`,
      tipPrefix: "Date: ",
      ariaLabel: "Growth of 100 comparison chart",
    });
  }
  renderHeroGrowth("ALL");

  document.querySelectorAll("#hero-range-pills button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#hero-range-pills button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderHeroGrowth(btn.dataset.range);
    });
  });

  // Animated mini mix preview bars in Hero
  const heroMixEl = document.getElementById("hero-mix-bars");
  if (heroMixEl) {
    const items = [
      ["Equity", 55, "#D4D4D8"],
      ["Debt", 25, "#10B981"],
      ["Gold", 20, "#EAB308"],
    ];
    heroMixEl.innerHTML = items.map(([k, pct, col]) => `
      <div style="margin:5px 0;">
        <div style="display:flex;justify-content:space-between;font-size:0.71rem;margin-bottom:2px;">
          <span style="color:#D4D4D8;">${k}</span><strong style="color:${col};">${pct}%</strong>
        </div>
        <div style="height:6px;background:#27272A;border-radius:99px;overflow:hidden;">
          <div style="height:100%;width:${pct}%;background:${col};border-radius:99px;transition:width 0.6s ease;"></div>
        </div>
      </div>`).join("");
  }

  /* =====================================================================
     6. DUAL INFINITE STOCK MARQUEE & LIVE STOCK PULSE CARDS
     ===================================================================== */
  function buildTickerPill(t) {
    const up = t.chg >= 0;
    return `<div class="ticker-pill" data-cursor="${escapeHtml(t.sym)}">
      <div>
        <div class="tk-sym">${escapeHtml(t.sym)}</div>
        <div class="tk-sec">${escapeHtml(t.sec)}</div>
      </div>
      ${renderSparkSVG(t.spark, up ? "#34d399" : "#fb7185", 52, 20)}
      <div style="text-align:right;">
        <div class="tk-price">${fmtINR(t.price)}</div>
        <span class="tk-chg ${up ? "up" : "dn"}">${up ? "▲" : "▼"} ${Math.abs(t.chg).toFixed(1)}%</span>
      </div>
    </div>`;
  }

  const r1 = document.getElementById("marquee-row-1");
  const r2 = document.getElementById("marquee-row-2");
  if (r1 && r2) {
    const firstHalf = DATA.ticker.slice(0, 8).map(buildTickerPill).join("");
    const secondHalf = DATA.ticker.slice(8).map(buildTickerPill).join("");
    r1.innerHTML = firstHalf + firstHalf;
    r2.innerHTML = secondHalf + secondHalf;
  }

  const pulseGrid = document.getElementById("stock-pulse-grid");
  const featured = DATA.ticker.slice(0, 8);
  function renderPulseCards() {
    if (!pulseGrid) return;
    pulseGrid.innerHTML = featured.map((t, i) => {
      const up = t.chg >= 0;
      const col = up ? "#34d399" : "#fb7185";
      return `<div class="stock-row reveal reveal-delay-${i % 4}" data-cursor="${escapeHtml(t.sec)}">
        <div class="stock-card-top">
          <div>
            <div class="tk-sym" style="font-size:0.9rem;">${escapeHtml(t.sym)}</div>
            <div class="tk-sec">${escapeHtml(t.sec)} • NSE</div>
          </div>
          <span class="tk-chg ${up ? "up" : "dn"}">${up ? "+" : ""}${t.chg.toFixed(1)}%</span>
        </div>
        <div class="stock-card-val">${fmtINR(t.price)}</div>
        ${renderSparkSVG(t.spark, col, 210, 38).replace('width="210" height="38"', 'style="width:100%;height:38px;"')}
      </div>`;
    }).join("");
  }
  renderPulseCards();

  /* =====================================================================
     7. ANIMATED REBALANCING FLOW DIAGRAM (Moving Beams)
     ===================================================================== */
  const flowWrap = document.getElementById("flow-svg-wrap");
  if (flowWrap) {
    flowWrap.innerHTML = `
      <svg class="dash-svg" viewBox="0 0 920 230" role="img" aria-label="Animated portfolio rebalancing flow diagram">
        <defs>
          <linearGradient id="beamGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#10B981"/>
            <stop offset="50%" stop-color="#EAB308"/>
            <stop offset="100%" stop-color="#EAB308"/>
          </linearGradient>
        </defs>

        <!-- Moving dashed beams Left -> Engine -->
        <path class="beam-dash" d="M180,36 C280,36 300,115 390,115" fill="none" stroke="#EAB308" stroke-width="2.5" opacity="0.8"/>
        <path class="beam-dash" d="M180,90 C280,90 300,115 390,115" fill="none" stroke="#34d399" stroke-width="2.5" opacity="0.8"/>
        <path class="beam-dash" d="M180,144 C280,144 300,115 390,115" fill="none" stroke="#EAB308" stroke-width="2.5" opacity="0.8"/>
        <path class="beam-dash" d="M180,198 C280,198 300,115 390,115" fill="none" stroke="#A1A1AA" stroke-width="2.2" opacity="0.75"/>

        <!-- Moving dashed beams Engine -> Outputs -->
        <path class="beam-dash" d="M530,115 C610,115 630,62 720,62" fill="none" stroke="url(#beamGrad)" stroke-width="2.8"/>
        <path class="beam-dash" d="M530,115 C610,115 630,168 720,168" fill="none" stroke="url(#beamGrad)" stroke-width="2.8"/>

        <!-- Left input asset pills -->
        ${[
          [36, "NSE Stocks & ETFs", "Equity Risk", "#EAB308"],
          [90, "Bonds & Debt Funds", "Stability", "#34d399"],
          [144, "GOLDBEES ETF", "Crash Hedge", "#EAB308"],
          [198, "Emergency Cash", "Safety Buffer", "#A1A1AA"],
        ].map(([y, title, sub, col]) => `
          <rect x="16" y="${y - 20}" width="164" height="40" rx="10" fill="#18181B" stroke="${col}" stroke-opacity="0.55" stroke-width="1.3"/>
          <circle cx="32" cy="${y}" r="4.5" fill="${col}"/>
          <text x="44" y="${y - 2}" font-size="11.5" font-weight="700" fill="#FAFAFA">${title}</text>
          <text x="44" y="${y + 12}" font-size="9.5" fill="#A1A1AA">${sub}</text>
        `).join("")}

        <!-- Center RiskLens Engine core -->
        <rect x="390" y="70" width="140" height="90" rx="18" fill="#18181B" stroke="#10B981" stroke-width="2"/>
        <text x="460" y="106" text-anchor="middle" font-size="13.5" font-weight="800" fill="#34D399">RiskLens</text>
        <text x="460" y="124" text-anchor="middle" font-size="10.5" font-weight="700" fill="#FAFAFA">Optimizer Core</text>
        <text x="460" y="142" text-anchor="middle" font-size="9" fill="#A1A1AA">Overlap • Cap • VaR</text>

        <!-- Right outputs -->
        <rect x="720" y="34" width="184" height="56" rx="12" fill="#18181B" stroke="#34d399" stroke-opacity="0.6" stroke-width="1.5"/>
        <text x="738" y="57" font-size="12" font-weight="800" fill="#34d399">Analyst Consensus</text>
        <text x="738" y="74" font-size="10" fill="#D4D4D8">3rd-party views (no advice)</text>

        <rect x="720" y="140" width="184" height="56" rx="12" fill="#18181B" stroke="#EAB308" stroke-opacity="0.6" stroke-width="1.5"/>
        <text x="738" y="163" font-size="12" font-weight="800" fill="#FDE047">Crash-Tested Proof</text>
        <text x="738" y="180" font-size="10" fill="#D4D4D8">Mar 2020 &amp; Frontier verified</text>
      </svg>`;
  }

  /* =====================================================================
     8. MARCH 2020 CRASH CHART + EFFICIENT FRONTIER + RISK SIMULATOR
     ===================================================================== */
  renderLineChart("crash-chart-wrap", {
    W: 600, H: 250,
    labels: DATA.mDates,
    minY: -40, maxY: 0,
    series: [
      { label: "Bank-Heavy Sample", values: DATA.mBankHeavy, color: "#fb7185", width: 2.3 },
      { label: "Nifty 50 ETF", values: DATA.mNifty, color: "#D4D4D8", width: 2.1 },
      { label: "RiskLens Balanced", values: DATA.mBalanced, color: "#10B981", width: 2.8 },
    ],
    yFmt: (v) => (v === 0 ? "0%" : `${v.toFixed(0)}%`),
    vFmt: (v) => (v === 0 ? "0%" : `${v.toFixed(1)}%`),
    tipPrefix: "2020-",
    ariaLabel: "March 2020 crash drawdown comparison",
  });

  function renderFrontier(eqPct) {
    const el = document.getElementById("frontier-chart-wrap");
    if (!el) return;
    const W = 440, H = 250, P = { t: 18, r: 22, b: 36, l: 48 };
    const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const x = (vol) => P.l + ((vol - 4) / 20) * iw;
    const y = (ret) => P.t + ih - ((ret - 6) / 14) * ih;

    const curve = [];
    for (let v = 5; v <= 22; v += 0.8) {
      const r = 7.2 + Math.sqrt(v - 4.2) * 2.55;
      curve.push([v, r]);
    }
    const curveD = curve.map(([v, r], i) => `${i === 0 ? "M" : "L"}${x(v).toFixed(1)},${y(r).toFixed(1)}`).join(" ");

    const userVol = 5.2 + (eqPct / 100) * 15.6;
    const userRet = 7.2 + Math.sqrt(Math.max(0.8, userVol - 4.2)) * 2.55;

    let grid = "";
    for (let i = 0; i <= 4; i++) {
      const rv = 6 + i * 3.5;
      grid += `<line x1="${P.l}" y1="${y(rv).toFixed(1)}" x2="${W - P.r}" y2="${y(rv).toFixed(1)}" stroke="rgba(39, 39, 42,0.5)"/>`;
      grid += `<text x="${P.l - 8}" y="${(y(rv) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#A1A1AA">${rv.toFixed(0)}%</text>`;
      const vv = 4 + i * 5;
      grid += `<text x="${x(vv).toFixed(1)}" y="${H - 18}" text-anchor="middle" font-size="10" fill="#A1A1AA">${vv}%</text>`;
    }

    el.innerHTML = `
      <svg class="dash-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Risk versus return efficient frontier">
        ${grid}
        <path d="${curveD}" fill="none" stroke="#10B981" stroke-width="2.6"/>
        <circle cx="${x(18.5).toFixed(1)}" cy="${y(13.2).toFixed(1)}" r="6" fill="#fb7185" stroke="#09090B" stroke-width="1.6"/>
        <text x="${(x(18.5) - 6).toFixed(1)}" y="${(y(13.2) + 18).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#fb7185" font-weight="700">Bank-Heavy</text>
        <circle cx="${x(userVol).toFixed(1)}" cy="${y(userRet).toFixed(1)}" r="12" fill="rgba(234, 179, 8,0.22)"/>
        <circle cx="${x(userVol).toFixed(1)}" cy="${y(userRet).toFixed(1)}" r="6.5" fill="#EAB308" stroke="#fff" stroke-width="2"/>
        <text x="${x(userVol).toFixed(1)}" y="${(y(userRet) - 14).toFixed(1)}" text-anchor="middle" font-size="10" fill="#FEF9C3" font-weight="800">Your Mix (${eqPct}% eq)</text>
        <text x="${P.l + iw / 2}" y="${H - 2}" text-anchor="middle" font-size="10" fill="#A1A1AA">Expected Volatility (%)</text>
        <text x="13" y="${P.t + ih / 2}" text-anchor="middle" font-size="10" fill="#A1A1AA" transform="rotate(-90 13 ${P.t + ih / 2})">Return (%)</text>
      </svg>`;
  }

  function renderSimDonut(eq, debt, gold) {
    const r = 52, c = 2 * Math.PI * r;
    const segs = [
      ["Equity", eq, "#D4D4D8"],
      ["Debt", debt, "#10B981"],
      ["Gold", gold, "#EAB308"],
    ];
    let off = 0;
    const arcs = segs.map(([_, pct, col]) => {
      const len = (pct / 100) * c;
      const el = `<circle cx="72" cy="72" r="${r}" fill="none" stroke="${col}" stroke-width="18" stroke-dasharray="${len.toFixed(1)} ${(c - len).toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 72 72)"/>`;
      off += len;
      return el;
    }).join("");
    return `
      <div style="display:flex;flex-direction:column;align-items:center;gap:10px;">
        <svg width="144" height="144" viewBox="0 0 144 144" aria-label="Simulated asset mix donut">
          <circle cx="72" cy="72" r="${r}" fill="none" stroke="#27272A" stroke-width="18"/>
          ${arcs}
          <text x="72" y="68" text-anchor="middle" font-size="10" fill="#A1A1AA">EQUITY</text>
          <text x="72" y="88" text-anchor="middle" font-size="20" font-weight="800" fill="#FAFAFA">${eq}%</text>
        </svg>
        <div style="display:flex;gap:12px;font-size:0.75rem;">
          ${segs.map(([k, p, col]) => `<span><strong style="color:${col};">●</strong> ${k} ${p}%</span>`).join("")}
        </div>
      </div>`;
  }

  function renderSimRadar(eqPct) {
    const axes = ["Risk Fit", "Diversif.", "Corr.", "Sector", "Crash Fit"];
    const scores = [
      Math.round(92 - Math.abs(eqPct - 55) * 0.45),
      Math.round(88 - Math.max(0, eqPct - 60) * 0.4),
      Math.round(84 - Math.max(0, eqPct - 50) * 0.35),
      Math.round(86 - Math.max(0, eqPct - 65) * 0.5),
      Math.round(95 - eqPct * 0.42),
    ];
    const cx = 115, cy = 96, R = 64;
    const pt = (i, frac) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      return [cx + R * frac * Math.cos(a), cy + R * frac * Math.sin(a)];
    };
    const rings = [0.33, 0.66, 1].map((l) =>
      `<polygon points="${axes.map((_, i) => pt(i, l).map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="rgba(39, 39, 42,0.75)" stroke-width="1"/>`
    ).join("");
    const poly = scores.map((v, i) => pt(i, v / 100).map((p) => p.toFixed(1)).join(",")).join(" ");
    const labels = axes.map((name, i) => {
      const [lx, ly] = pt(i, 1.28);
      return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#D4D4D8">${name}</text>`;
    }).join("");
    return `<svg viewBox="0 0 230 192" style="width:100%;max-width:230px;margin:0 auto;display:block;" aria-label="Simulated portfolio health radar">
      ${rings}
      <polygon points="${poly}" fill="rgba(16, 185, 129,0.26)" stroke="#10B981" stroke-width="2.2"/>
      ${labels}
    </svg>`;
  }

  function updateSimulator(eqPct) {
    const eq = Number(eqPct);
    const gold = eq >= 70 ? 15 : 20;
    const debt = 100 - eq - gold;
    const label = eq <= 35 ? "Conservative" : eq <= 65 ? "Moderate" : "Aggressive";
    const badge = document.getElementById("sim-profile-badge");
    if (badge) badge.textContent = `${label} • ${eq}% Equity`;

    const estVol = (5.2 + (eq / 100) * 15.6).toFixed(1);
    const estRet = (7.2 + Math.sqrt(Math.max(0.8, Number(estVol) - 4.2)) * 2.55).toFixed(1);
    const estCrash = (-(eq * 0.36 + gold * 0.11 - 2.2)).toFixed(1);
    const estHealth = Math.round(92 - Math.abs(eq - 55) * 0.35);

    document.getElementById("sim-donut-wrap").innerHTML = renderSimDonut(eq, debt, gold);
    document.getElementById("sim-radar-wrap").innerHTML = renderSimRadar(eq);
    document.getElementById("sim-kpis").innerHTML = `
      <div class="sim-kpi"><div class="k-lbl">Health Est.</div><div class="k-val pos">${estHealth}/100</div></div>
      <div class="sim-kpi"><div class="k-lbl">Crash Drop</div><div class="k-val ${Math.abs(estCrash) > 22 ? "neg" : "warn-txt"}">${estCrash}%</div></div>
      <div class="sim-kpi"><div class="k-lbl">Volatility</div><div class="k-val" style="color:#EAB308;">${estVol}%</div></div>
      <div class="sim-kpi"><div class="k-lbl">Hist. Return</div><div class="k-val teal">${estRet}%</div></div>`;
    renderFrontier(eq);
  }

  const slider = document.getElementById("risk-slider");
  if (slider) {
    slider.addEventListener("input", () => {
      updateSimulator(slider.value);
      document.querySelectorAll("#sim-presets button").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.eq) === Number(slider.value));
      });
    });
  }
  document.querySelectorAll("#sim-presets button").forEach((btn) => {
    btn.addEventListener("click", () => {
      slider.value = btn.dataset.eq;
      updateSimulator(btn.dataset.eq);
      document.querySelectorAll("#sim-presets button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    });
  });
  updateSimulator(55);

  /* =====================================================================
     9. SCROLL PROGRESS, SECTION DOTS, REVEAL ANIMATIONS & COUNTERS
     ===================================================================== */
  const progressBar = document.getElementById("scroll-progress");
  const dots = document.querySelectorAll(".section-dots a");
  const sections = ["intro", "markets", "engine", "risk-lab"].map((id) => document.getElementById(id)).filter(Boolean);
  let sectionTops = [];
  let maxScroll = 1;
  let scrollTicking = false;

  function cacheSectionOffsets() {
    maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    sectionTops = sections.map((s) => ({ id: s.id, top: s.offsetTop }));
  }

  function updateScrollUI() {
    scrollTicking = false;
    const y = window.scrollY || window.pageYOffset || 0;
    const pct = Math.min(100, Math.max(0, (y / maxScroll) * 100));
    if (progressBar) progressBar.style.width = `${pct.toFixed(2)}%`;

    const trigger = y + window.innerHeight * 0.42;
    let activeId = sectionTops[0]?.id;
    for (const s of sectionTops) {
      if (s.top <= trigger) activeId = s.id;
    }
    dots.forEach((d) => d.classList.toggle("active", d.dataset.section === activeId));
  }

  cacheSectionOffsets();
  window.addEventListener("load", () => {
    cacheSectionOffsets();
    updateScrollUI();
  }, { passive: true });
  window.addEventListener("scroll", () => {
    if (!scrollTicking) {
      scrollTicking = true;
      requestAnimationFrame(updateScrollUI);
    }
  }, { passive: true });
  updateScrollUI();

  const revealObs = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) {
        en.target.classList.add("visible");
        revealObs.unobserve(en.target);
      }
    });
  }, { threshold: 0.14 });
  document.querySelectorAll(".reveal").forEach((el) => revealObs.observe(el));

  // Animated hero number counters
  document.querySelectorAll("[data-count]").forEach((el) => {
    const target = Number(el.dataset.count);
    const decimals = Number(el.dataset.decimals || 0);
    const prefix = el.dataset.prefix || "";
    const suffix = el.dataset.suffix || "";
    const start = performance.now();
    const dur = 1150;
    function step(now) {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = `${prefix}${(target * eased).toFixed(decimals)}${suffix}`;
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  });
})();

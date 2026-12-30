# RiskLens

**Quantitative Portfolio Risk Analysis & External Analyst Consensus Terminal for Indian Equities (NSE).**

> **SEBI-Safe Analysis Positioning:** RiskLens is strictly a **quantitative analysis tool** — not a SEBI-registered Investment Adviser or Research Analyst. It does **not** issue buy, sell, or hold recommendations. Mathematical min-variance benchmarks and third-party analyst consensus views are surfaced solely as informational inputs so the portfolio manager or investor decides independently.

---

## Highlights

- **Interactive Front Dashboard (`/`)** — Real bundled NSE series (2021–2026 & March 2020), dual-row moving stock ticker strip, animated portfolio analysis flow, interactive risk-profile simulator (donut + 5-axis radar + frontier), scroll progress & reveals, and desktop-only cursor FX (`Cursor FX: ON/OFF`).
- **Smooth Cross-Device UI** — Optimized for **Android, iOS, and desktop** (GPU transforms, off-screen canvas/marquee pausing, `100svh` hero, `safe-area-inset-*` padding, `16px` mobile inputs, `prefers-reduced-motion` support).
- **Full NSE Coverage (2,669 Stocks)** — Instant autocomplete across the official NSE equity master list (`engine/data/nse_symbols.json`) backed by on-demand Yahoo Finance fetching and local disk caching (`engine/data/dynamic_cache/`), keeping bundled baseline CSVs untouched.
- **5-Axis Portfolio Health Terminal** — Look-through scoring across **Risk fit (30%)**, **Concentration (25%)**, **Correlation (15%)**, **Sector exposure (15%)**, and **March 2020 Crash fit (15%)**, with ETF constituent look-through, Sankey flow, Ledoit-Wolf shrinkage correlation matrix, and interactive dark-quant SVG charts.
- **Model Variance & Live External Analyst Consensus** — Neutral `Under-weight` / `Over-weight` comparisons vs. a capped minimum-variance benchmark (zero return forecasting) paired with live aggregated **third-party analyst consensus** (`Strong Buy` / `Buy` / `Hold` / `Sell`, analyst counts, target range, implied upside/downside) via `yfinance` — plus direct Screener / TradingView links when offline.
- **Independent Proof & Out-of-Sample Suite** — March 2020 daily drawdown replay, expanding-window walk-forward backtest (CAGR, Sharpe, Sortino, Calmar, win rate), **1,000-scenario historical bootstrap**, historical & shock stress matrix (`−20%` / `−35%`), **rolling 12-month volatility**, VaR/CVaR (95%), diversification ratio, and naive `1/N` equal-weight check.
- **Number-Verified Plain-Word Summary** — Optional Gemini explanation guarded by strict fact-checking (`engine/number_check.py`) with automatic deterministic offline template fallback.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["Client (client/ — Vanilla HTML/CSS/JS)"]
    D["dashboard.html (Intro & Graphs)"]
    W["5-Step Workflow\nindex -> upload -> health -> fix -> proof"]
  end

  subgraph Node["Web Server (server/server.js :3000)"]
    EX["Express 5 Static + API Proxy\n/api/*"]
    MDB["MongoDB (Optional)"]
  end

  subgraph Engine["Quant Engine (engine/main.py :8000 — FastAPI)"]
    RP["risk_profile.py & emergency_cash.py"]
    PF["portfolio.py & market_store.py"]
    HS["health_score.py & replay.py"]
    OP["optimizer.py (CVXPY + Ledoit-Wolf)"]
    AN["analytics.py (Proof & Backtest)"]
    AC["analyst_consensus.py (1h TTL cache)"]
    AI["explain.py + number_check.py"]
  end

  subgraph Data["Data Layer (engine/data/)"]
    CSV["Bundled CSVs\nmonthly_prices.csv\nmarch_2020.csv\nuniverse.csv\netf_holdings.csv"]
    ML["nse_symbols.json\n(2,669 NSE equities)"]
    DC["dynamic_cache/\n(gitignored runtime cache)"]
  end

  EXT["Yahoo Finance (yfinance)\nOn-demand prices & consensus"]
  GEM["Google Gemini (Optional)"]

  D --> EX
  W --> EX
  EX --> MDB
  EX -->|"http://127.0.0.1:8000"| Engine
  PF --> ML
  PF --> CSV
  PF --> DC
  PF -.->|"Cache miss only"| EXT
  AC -.->|"Live consensus"| EXT
  HS --> CSV
  OP --> CSV
  AN --> CSV
  AI -.->|"If GEMINI_API_KEY set"| GEM
```

---

## End-to-End User Workflow

```mermaid
flowchart TD
  Start["/ (dashboard.html)\nIntro Graphs, Moving NSE Tape,\nRisk Simulator & Single CTA"] --> S1
  S1["Step 1 — Risk Profile (index.html)\n13 Capacity & Willingness Qs + Emergency Cash"] --> S2
  S2["Step 2 — Holdings (upload.html)\nCSV Upload, Pitch Sample, or Manual Builder\nwith Live Search across 2,669 NSE Stocks"] --> S3
  S3["Step 3 — Health Check (health.html)\n5-Axis Radar, Look-Through Overlap,\nSankey Flow, Correlation & Risk Ratios"] --> S4
  S4["Step 4 — Analysis & Consensus (fix.html)\nModel Variance vs. Min-Var Benchmark +\nLive 3rd-Party Analyst Consensus + CSV Export"] --> S5
  S5["Step 5 — Proof & Backtest (proof.html)\nMarch 2020 Replay, Walk-Forward, Frontier,\n1,000-Run Bootstrap, Stress & 1/N Check"]
  S5 --> Print["Print / Save PDF Report\nor Start Over"]
```

---

## On-Demand NSE Stock Lookup Flow

All ~103 baseline stocks/ETFs stay permanently unchanged in `engine/data/monthly_prices.csv` and `march_2020.csv`. When a user searches or adds **any other NSE ticker** (e.g., `IRCTC` or `ZOMATO.NS`), it flows through the cache layer:

```mermaid
flowchart TD
  In["User types NSE ticker\n(e.g. IRCTC or IRCTC.NS)"] --> Norm["normalize_symbol()\nAppends .NS if missing"]
  Norm --> Base{"In bundled\nmonthly_prices.csv?"}
  Base -- Yes --> Fast["Fast path: source = 'saved'\nZero network, baseline untouched"]
  Base -- No --> Cache{"In engine/data/\ndynamic_cache/?"}
  Cache -- Yes --> Load["Load JSON from disk (<2ms)\nsource = 'cached'"]
  Cache -- No --> Fetch["Fetch once via yfinance:\nMonthly closes, Mar 2020, Sector\nSave JSON to dynamic_cache/"]
  Fetch --> Inject["Inject into runtime DataFrames\n(monthly, crash, SECTORS, latest)"]
  Load --> Inject
  Inject --> Warn{"<36 months or\nno Mar 2020 data?"}
  Warn -- Yes --> Graceful["Keep in valuation & sector view;\nflag warning & skip in 36m math"]
  Warn -- No --> Full["Included in all risk metrics,\nreplay & optimizer checks"]
```

---

## Quick Start (Local)

### Prerequisites
- **Python 3.10+** (project venv at `.venv/`)
- **Node.js 18+** (with `server/node_modules` installed)

### 1. Start the Python Quant Engine (Terminal 1 — port `8000`)
```powershell
cd engine
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

### 2. Start the Node/Express Server (Terminal 2 — port `3000`)
```powershell
cd server
node server.js
```

### 3. Open the App
- **Front Dashboard:** http://127.0.0.1:3000
- **Risk Profile (Quiz) directly:** http://127.0.0.1:3000/index.html

> **Important:** Do **not** open HTML files with VS Code Live Server (`:5500`) — it cannot handle `POST /api/*` requests and will return `405 Method Not Allowed`. Always open `http://127.0.0.1:3000`.

### Optional Environment Variables
- `server/.env`:
  - `PORT=3000`
  - `ENGINE_URL=http://127.0.0.1:8000`
  - `MONGODB_URI=...` *(optional — offline demo works without it)*
- `engine/.env`:
  - `GEMINI_API_KEY=...` *(optional — falls back to deterministic template mode without it)*

### Share Temporarily Without Deploying (Optional)
With both terminals above running, open a **third terminal** and run:
```powershell
cloudflared tunnel --url http://127.0.0.1:3000
```
Share the printed `https://*.trycloudflare.com` URL (opens directly with no password prompt while your terminals stay open).

---

## API Reference

All frontend calls go to Express on `:3000`, which proxies `/api/*` directly to FastAPI on `:8000`.

| Method | Express Route | FastAPI Route | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/test` | `/test` | Check engine & optional Gemini status |
| `GET` | `/api/sample` | `/sample` | Load `samples/sample_portfolio.csv` |
| `GET` | `/api/universe` | `/universe` | List bundled NSE stocks & ETFs with latest saved prices |
| `GET` | `/api/search?q=&limit=` | `/search` | Autocomplete across saved universe + all 2,669 NSE equities |
| `POST` | `/api/stock/ensure` | `/stock/ensure` | Fetch/cache a dynamic NSE stock into runtime memory |
| `POST` | `/api/profile` | `/profile` | Score 13-question capacity & willingness profile |
| `POST` | `/api/upload` | `/upload` | Validate & parse CSV portfolio (auto-resolves NSE tickers) |
| `POST` | `/api/health` | `/health` | Compute 5-axis health score, overlap & March 2020 replay |
| `POST` | `/api/insights` | `/insights` | Risk metrics, correlation matrix, backcast, flow & fundamentals |
| `POST` | `/api/fix` | `/fix` | Capped min-variance model variance vs. current holdings |
| `POST` | `/api/consensus` | `/consensus` | External third-party analyst consensus (reference only) |
| `POST` | `/api/explain` | `/explain` | Fact-checked AI / template objective risk summary |
| `POST` | `/api/analytics` | `/analytics` | Efficient frontier, walk-forward backtest & `proof_suite` |

---

## Proof & Backtest Methodology

| Check | Method | Key Metrics |
| :--- | :--- | :--- |
| **March 2020 Replay** | Out-of-sample daily crash window (1 Jan – 31 Mar 2020) | Peak-to-trough fall, coverage %, equity-share vs. weight attribution |
| **Walk-Forward Backtest** | Expanding window (36m+ train), quarterly rebalance | Total return, CAGR, realized vol, max DD, Sharpe, Sortino, Calmar, win % |
| **1,000-Run Bootstrap** | Seeded (`42`) resampled 12-month historical paths | P5 worst tail, P10, Median, P90, loss probability, tolerance breach % |
| **Stress Scenario Matrix** | Worst 6-mo, worst 1-mo, `−20%` & `−35%` equity shocks | Current vs. min-var drawdown side-by-side (modest gold hedge) |
| **Rolling Volatility** | 12-month rolling annualized standard deviation | Windows where min-var realized lower volatility than current mix |
| **1/N & Tail-Risk Check** | Benchmark against naive equal-weight `1/N` mix | 95% monthly VaR, CVaR / expected shortfall, diversification ratio, `N_eff` |

---

## Running Tests & Maintenance

```powershell
# Run the full Python engine test suite (31 tests)
.\.venv\Scripts\python.exe -m pytest engine/tests -q

# Refresh baseline CSVs (only if you intentionally want to update bundled data)
.\.venv\Scripts\python.exe engine\scripts\download_data.py

# Refresh optional local fundamentals snapshot
.\.venv\Scripts\python.exe engine\scripts\download_fundamentals.py
```

---

## Project Structure

```text
RiskLens/
├── client/
│   ├── dashboard.html        # Front intro dashboard (/)
│   ├── index.html            # Step 1: 13-question risk profile
│   ├── upload.html           # Step 2: CSV / manual holdings with NSE search
│   ├── health.html           # Step 3: 5-axis health terminal
│   ├── fix.html              # Step 4: Risk model variance & analyst consensus
│   ├── proof.html            # Step 5: Proof & out-of-sample backtests
│   ├── css/                  # Open dark-quant responsive stylesheets
│   └── js/                   # Vanilla JS charts, cursor FX, tooltips & API client
├── server/
│   └── server.js             # Express 5 static host & /api proxy (port 3000)
├── engine/
│   ├── main.py               # FastAPI quant service (port 8000)
│   ├── risk_profile.py       # Capacity vs. willingness scoring & equity caps
│   ├── emergency_cash.py     # Emergency reserve deduction
│   ├── portfolio.py          # CSV validator + dynamic ticker fallback
│   ├── market_store.py       # 2,669 NSE directory + on-demand disk cache
│   ├── health_score.py       # 5-axis scoring, ETF look-through & sector caps
│   ├── replay.py             # March 2020 daily crash replay engine
│   ├── optimizer.py          # Capped min-variance CVXPY + Ledoit-Wolf solver
│   ├── analytics.py          # Frontier, walk-forward, bootstrap & stress suite
│   ├── analyst_consensus.py  # Live 3rd-party consensus (1h TTL, no fabrication)
│   ├── explain.py            # Objective summary (Gemini or template)
│   ├── number_check.py       # Numeric verification guard for AI output
│   ├── data/
│   │   ├── monthly_prices.csv
│   │   ├── march_2020.csv
│   │   ├── universe.csv
│   │   ├── etf_holdings.csv
│   │   ├── nse_symbols.json  # Official 2,669 NSE equity master list
│   │   └── dynamic_cache/    # Runtime cache (gitignored)
│   ├── scripts/              # Data & fundamentals download helpers
│   └── tests/                # 31 pytest unit & integration tests
└── samples/
    └── sample_portfolio.csv  # Illustrative bank-heavy demo portfolio
```

---

## Disclaimer

RiskLens is an **educational and analytical software tool**. It is **not** a SEBI-registered Investment Adviser or Research Analyst, does not provide personalized investment advice or buy/sell/hold recommendations, and excludes taxes, brokerage, and slippage. Past performance and historical replays do not guarantee future results. External analyst consensus ratings are sourced from third parties for informational reference only. All investment decisions rest solely with the portfolio manager or investor.

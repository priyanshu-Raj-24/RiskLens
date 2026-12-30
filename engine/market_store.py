"""Master NSE symbol directory + on-demand yfinance cache layer.

Guarantees ZERO changes to existing bundled CSV data (`monthly_prices.csv`,
`march_2020.csv`, `universe.csv`, `etf_holdings.csv`) or behavior for any
already-saved stock/ETF. Only fetches & caches symbols NOT in the base dataset.
"""

from datetime import datetime, timezone
import json
from pathlib import Path
import re

import pandas as pd

DATA = Path(__file__).parent / "data"
MASTER_PATH = DATA / "nse_symbols.json"
CACHE_DIR = DATA / "dynamic_cache"

_SECTOR_MAP = {
    "financial services": "Financials",
    "financial": "Financials",
    "banks": "Financials",
    "technology": "IT",
    "information technology": "IT",
    "consumer defensive": "Consumer",
    "consumer cyclical": "Consumer",
    "healthcare": "Health",
    "health": "Health",
    "basic materials": "Industry and materials",
    "industrials": "Industry and materials",
    "energy": "Energy and utilities",
    "utilities": "Energy and utilities",
    "communication services": "Telecom",
    "real estate": "Realty",
}

_MASTER_LIST: list[dict] | None = None
_MASTER_MAP: dict[str, dict] | None = None


def _load_master() -> tuple[list[dict], dict[str, dict]]:
    global _MASTER_LIST, _MASTER_MAP
    if _MASTER_LIST is not None and _MASTER_MAP is not None:
        return _MASTER_LIST, _MASTER_MAP
    items: list[dict] = []
    if MASTER_PATH.exists():
        try:
            raw = json.loads(MASTER_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, list):
                items = raw
        except Exception:
            items = []
    _MASTER_LIST = items
    _MASTER_MAP = {it["symbol"].upper(): it for it in items if it.get("symbol")}
    return _MASTER_LIST, _MASTER_MAP


def normalize_symbol(raw: str) -> str:
    s = str(raw or "").strip().upper()
    if not s:
        return ""
    if not s.endswith(".NS") and not s.endswith(".BO"):
        # Only append .NS if the bare ticker exists in master list or looks like an NSE ticker
        _, mmap = _load_master()
        if f"{s}.NS" in mmap or re.fullmatch(r"[A-Z0-9&-]{1,20}", s):
            return f"{s}.NS"
    return s


def _cache_file(symbol: str) -> Path:
    safe = re.sub(r"[^A-Z0-9._-]", "_", symbol.upper())
    return CACHE_DIR / f"{safe}.json"


def _map_sector(yf_sector: str, yf_industry: str = "") -> str:
    ind = str(yf_industry or "").lower()
    if any(k in ind for k in ("auto", "vehicle", "motor", "tyre")):
        return "Auto"
    sec = str(yf_sector or "").strip().lower()
    return _SECTOR_MAP.get(sec, "Other")


def _read_cache(symbol: str) -> dict | None:
    path = _cache_file(symbol)
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _inject_into_runtime(symbol: str, rec: dict, monthly_df, crash_df, sectors_dict, latest_series=None):
    """Add a dynamic symbol's series into in-memory DataFrames without touching base CSVs."""
    # Inject monthly prices aligned cleanly onto existing monthly.index (no backfill before IPO)
    m_prices = rec.get("monthly") or {}
    if m_prices and symbol not in monthly_df.columns:
        s = pd.Series({k: float(v) for k, v in m_prices.items() if v is not None}, dtype=float)
        # Align by YYYY-MM prefix so month-end timestamps match seamlessly
        idx_keys = [str(d)[:7] for d in monthly_df.index]
        ym_map = {str(k)[:7]: float(v) for k, v in s.items()}
        aligned = [ym_map.get(ym, float("nan")) for ym in idx_keys]
        monthly_df[symbol] = pd.Series(aligned, index=monthly_df.index, dtype=float)

    # Inject March 2020 daily prices aligned to crash.index (only if fetched)
    c_prices = rec.get("march_2020") or {}
    if symbol not in crash_df.columns:
        if c_prices:
            c_map = {str(k)[:10]: float(v) for k, v in c_prices.items() if v is not None}
            aligned_c = [c_map.get(str(d)[:10], float("nan")) for d in crash_df.index]
            crash_df[symbol] = pd.Series(aligned_c, index=crash_df.index, dtype=float).ffill()
        else:
            crash_df[symbol] = pd.Series([float("nan")] * len(crash_df.index), index=crash_df.index, dtype=float)

    if symbol not in sectors_dict:
        sectors_dict[symbol] = rec.get("sector") or "Other"

    if latest_series is not None and symbol not in latest_series.index and rec.get("price"):
        latest_series.loc[symbol] = float(rec["price"])


def _fetch_from_yf(symbol: str) -> dict:
    import yfinance as yf

    ticker = yf.Ticker(symbol)
    end_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    hist_m = ticker.history(start="2021-11-01", end=end_date, auto_adjust=True)
    if hist_m is None or hist_m.empty or "Close" not in hist_m.columns:
        raise ValueError(f"No historical price data found on Yahoo Finance for '{symbol}'")

    monthly_close = hist_m["Close"].dropna().resample("ME").last().dropna()
    if monthly_close.empty:
        raise ValueError(f"No monthly closing prices found for '{symbol}'")

    monthly_dict = {str(idx)[:10]: round(float(val), 4) for idx, val in monthly_close.items()}
    latest_price = round(float(hist_m["Close"].dropna().iloc[-1]), 2)

    march_dict: dict[str, float] = {}
    try:
        hist_c = ticker.history(start="2020-01-01", end="2020-04-01", auto_adjust=True)
        if hist_c is not None and not hist_c.empty and "Close" in hist_c.columns:
            c_close = hist_c["Close"].dropna()
            march_dict = {str(idx)[:10]: round(float(val), 4) for idx, val in c_close.items()}
    except Exception:
        march_dict = {}

    sector = "Other"
    company_name = ""
    try:
        info = ticker.info or {}
        sector = _map_sector(info.get("sector", ""), info.get("industry", ""))
        company_name = str(info.get("shortName") or info.get("longName") or "").strip()
    except Exception:
        pass

    _, mmap = _load_master()
    if not company_name and symbol in mmap:
        company_name = mmap[symbol].get("name", "")

    rec = {
        "symbol": symbol,
        "name": company_name,
        "sector": sector,
        "price": latest_price,
        "months": len(monthly_dict),
        "has_march_2020": len(march_dict) > 0,
        "monthly": monthly_dict,
        "march_2020": march_dict,
        "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
    }

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    _cache_file(symbol).write_text(json.dumps(rec, separators=(",", ":")), encoding="utf-8")
    return rec


def ensure_symbol_loaded(raw_symbol: str, monthly_df, crash_df, sectors_dict, latest_series=None) -> dict:
    """Ensure a stock exists in runtime DataFrames. Saved base symbols return immediately unchanged."""
    symbol = normalize_symbol(raw_symbol)
    if not symbol or symbol == "GOLDBEES.NS":
        raise ValueError(f"Unknown stock symbol '{raw_symbol}'")

    # Fast path: existing bundled CSV stock — NEVER modify or re-fetch
    if symbol in monthly_df.columns and symbol in sectors_dict and not _cache_file(symbol).exists():
        price = float(monthly_df[symbol].ffill().iloc[-1])
        months = int(monthly_df[symbol].pct_change(fill_method=None).iloc[1:].count())
        has_2020 = symbol in crash_df.columns and pd.notna(crash_df[symbol].iloc[0])
        return {
            "symbol": symbol,
            "source": "saved",
            "sector": sectors_dict[symbol],
            "price": round(price, 2),
            "months": months,
            "has_march_2020": bool(has_2020),
            "warnings": [],
        }

    # Cached dynamic stock path
    rec = _read_cache(symbol)
    source = "cached"
    if rec is None:
        rec = _fetch_from_yf(symbol)
        source = "fetched"

    _inject_into_runtime(symbol, rec, monthly_df, crash_df, sectors_dict, latest_series)

    warnings = []
    months = int(rec.get("months") or 0)
    if months < 36:
        warnings.append(f"Only {months} months of history (under 36m — skipped in long-term correlation).")
    if not rec.get("has_march_2020"):
        warnings.append("No March 2020 price history (excluded from crash replay coverage).")

    return {
        "symbol": symbol,
        "name": rec.get("name", ""),
        "source": source,
        "sector": rec.get("sector", "Other"),
        "price": rec.get("price"),
        "months": months,
        "has_march_2020": bool(rec.get("has_march_2020")),
        "fetched_at": rec.get("fetched_at"),
        "warnings": warnings,
    }


def ensure_holdings_loaded(holdings: list[dict], monthly_df, crash_df, sectors_dict, latest_series=None):
    """Best-effort load for all equity symbols inside a holdings list."""
    seen = set()
    for h in holdings or []:
        if h.get("asset_class") != "equity":
            continue
        sym = normalize_symbol(h.get("symbol", ""))
        if not sym or sym in seen:
            continue
        seen.add(sym)
        h["symbol"] = sym
        if sym in monthly_df.columns and sym in sectors_dict:
            continue
        try:
            ensure_symbol_loaded(sym, monthly_df, crash_df, sectors_dict, latest_series)
        except Exception:
            # Leave missing symbols to existing validation errors downstream
            pass


def search_symbols(query: str, monthly_df, sectors_dict, etfs_dict, limit: int = 20) -> list[dict]:
    """Instant autocomplete across saved ~103 stocks/ETFs + all 2,669 NSE stocks."""
    q = str(query or "").strip().upper()
    q_clean = q.replace(".NS", "")
    latest_saved = monthly_df.ffill().iloc[-1]
    master_list, master_map = _load_master()

    results: list[dict] = []
    seen: set[str] = set()

    def add_item(sym: str, name: str, sector: str, source: str, price=None, score: int = 0):
        if sym in seen or sym == "GOLDBEES.NS":
            return
        seen.add(sym)
        results.append({
            "symbol": sym,
            "name": name,
            "sector": sector,
            "source": source,
            "price": round(float(price), 2) if price is not None and pd.notna(price) else None,
            "_score": score,
        })

    # 1) Saved universe & ETFs first (instant offline)
    for sym in sorted(latest_saved.index):
        if sym == "GOLDBEES.NS":
            continue
        sec = "Index ETF" if sym in etfs_dict else sectors_dict.get(sym, "")
        if not sec:
            continue
        name = master_map.get(sym, {}).get("name", "")
        base = sym.replace(".NS", "")
        if not q_clean:
            add_item(sym, name, sec, "saved", latest_saved[sym], 1)
        elif base.startswith(q_clean):
            add_item(sym, name, sec, "saved", latest_saved[sym], 100 - len(base))
        elif q_clean in base or q_clean in name.upper():
            add_item(sym, name, sec, "saved", latest_saved[sym], 60)

    # 2) Full 2,669 NSE master equity list
    if q_clean:
        for it in master_list:
            sym = it["symbol"]
            if sym in seen:
                continue
            name = it.get("name", "")
            base = sym.replace(".NS", "")
            if base == q_clean:
                src = "cached" if _cache_file(sym).exists() else "live"
                add_item(sym, name, "NSE Equity", src, None, 120)
            elif base.startswith(q_clean):
                src = "cached" if _cache_file(sym).exists() else "live"
                add_item(sym, name, "NSE Equity", src, None, 85 - min(20, len(base)))
            elif q_clean in base or q_clean in name.upper():
                src = "cached" if _cache_file(sym).exists() else "live"
                add_item(sym, name, "NSE Equity", src, None, 40)

    results.sort(key=lambda x: (-x["_score"], x["symbol"]))
    out = []
    for r in results[:limit]:
        r.pop("_score", None)
        out.append(r)
    return out

"""Third-party aggregated analyst consensus fetcher (reference only, never advice).

RiskLens does NOT generate buy/sell recommendations. This module surfaces:
1. Optional local JSON snapshot at `engine/data/analyst_consensus.json` if provided
   by the user (e.g., from a licensed research feed).
2. Live aggregated consensus from Yahoo Finance (`yfinance`) when online, cached
   in memory for 1 hour to keep UI loads fast.
3. Honest `offline` / `no_coverage` status when neither source is available —
   never fabricating analyst ratings or brokerage calls.
"""

from datetime import datetime, timezone
import json
from pathlib import Path
import time

from health_score import ETFS

_CACHE_TTL_SEC = 3600
_CACHE: dict[str, tuple[float, dict]] = {}
_LOCAL_PATH = Path(__file__).parent / "data" / "analyst_consensus.json"

_RATING_LABELS = {
    "strong_buy": "Strong Buy",
    "buy": "Buy",
    "hold": "Hold",
    "underperform": "Underperform",
    "sell": "Sell",
    "strong_sell": "Strong Sell",
}


def _external_links(symbol: str) -> dict:
    clean = symbol.replace(".NS", "").replace(".BO", "").upper()
    return {
        "screener": f"https://www.screener.in/company/{clean}/consolidated/",
        "tradingview": f"https://in.tradingview.com/symbols/NSE-{clean}/",
    }


def _load_local_snapshot() -> tuple[dict, str | None, str | None]:
    if not _LOCAL_PATH.exists():
        return {}, None, None
    try:
        raw = json.loads(_LOCAL_PATH.read_text(encoding="utf-8"))
        return raw.get("symbols", {}), raw.get("as_of"), raw.get("source")
    except Exception:
        return {}, None, None


def _safe_float(val):
    try:
        f = float(val)
        return round(f, 2) if f == f else None
    except Exception:
        return None


def _fetch_yf_consensus(symbol: str) -> dict:
    now = time.time()
    cached = _CACHE.get(symbol)
    if cached and now - cached[0] < _CACHE_TTL_SEC:
        return cached[1]

    try:
        import yfinance as yf

        ticker = yf.Ticker(symbol)
        info = ticker.info or {}

        buy = hold = sell = 0
        try:
            rec_df = ticker.recommendations_summary
            if rec_df is not None and not rec_df.empty:
                row = rec_df.iloc[0]
                buy = int(row.get("strongBuy", 0) or 0) + int(row.get("buy", 0) or 0)
                hold = int(row.get("hold", 0) or 0)
                sell = int(row.get("sell", 0) or 0) + int(row.get("strongSell", 0) or 0)
        except Exception:
            pass

        total_analysts = buy + hold + sell
        info_count = int(info.get("numberOfAnalystOpinions") or 0)
        if total_analysts == 0 and info_count > 0:
            total_analysts = info_count

        rec_key = str(info.get("recommendationKey") or "").lower().strip()
        label = _RATING_LABELS.get(rec_key)
        target_mean = _safe_float(info.get("targetMeanPrice"))
        target_low = _safe_float(info.get("targetLowPrice"))
        target_high = _safe_float(info.get("targetHighPrice"))
        current_price = _safe_float(info.get("currentPrice") or info.get("regularMarketPrice"))

        upside_pct = None
        if target_mean and current_price and current_price > 0:
            upside_pct = round((target_mean / current_price - 1) * 100, 1)

        if not label and total_analysts == 0 and target_mean is None:
            result = {
                "symbol": symbol,
                "status": "no_coverage",
                "consensus": "No coverage",
                "analysts": 0,
                "buy": 0,
                "hold": 0,
                "sell": 0,
                "current_price": current_price,
                "target_mean": None,
                "target_low": None,
                "target_high": None,
                "upside_pct": None,
                "source": "Yahoo Finance (live)",
                "links": _external_links(symbol),
            }
        else:
            result = {
                "symbol": symbol,
                "status": "live",
                "consensus": label or "Mixed",
                "analysts": total_analysts,
                "buy": buy,
                "hold": hold,
                "sell": sell,
                "current_price": current_price,
                "target_mean": target_mean,
                "target_low": target_low,
                "target_high": target_high,
                "upside_pct": upside_pct,
                "source": "Yahoo Finance (live)",
                "links": _external_links(symbol),
            }
    except Exception:
        result = {
            "symbol": symbol,
            "status": "offline",
            "consensus": "Unavailable offline",
            "analysts": 0,
            "buy": 0,
            "hold": 0,
            "sell": 0,
            "current_price": None,
            "target_mean": None,
            "target_low": None,
            "target_high": None,
            "upside_pct": None,
            "source": "Offline",
            "links": _external_links(symbol),
        }

    _CACHE[symbol] = (now, result)
    return result


def get_analyst_consensus(holdings: list[dict]) -> dict:
    """Return third-party analyst consensus for equity stocks in `holdings`."""
    symbols = sorted(
        {
            str(h.get("symbol", "")).strip().upper()
            for h in (holdings or [])
            if h.get("asset_class") == "equity" and h.get("symbol")
        }
    )

    local_map, local_as_of, local_source = _load_local_snapshot()
    rows = []
    live_count = 0
    local_count = 0
    offline_count = 0

    for sym in symbols:
        if sym in ETFS:
            rows.append({
                "symbol": sym,
                "status": "etf",
                "consensus": "Index ETF",
                "analysts": 0,
                "buy": 0,
                "hold": 0,
                "sell": 0,
                "current_price": None,
                "target_mean": None,
                "target_low": None,
                "target_high": None,
                "upside_pct": None,
                "source": "N/A (diversified ETF)",
                "links": _external_links(sym),
            })
            continue

        if sym in local_map:
            entry = local_map[sym]
            local_count += 1
            rows.append({
                "symbol": sym,
                "status": "snapshot",
                "consensus": entry.get("consensus", "Mixed"),
                "analysts": int(entry.get("analysts") or 0),
                "buy": int(entry.get("buy") or 0),
                "hold": int(entry.get("hold") or 0),
                "sell": int(entry.get("sell") or 0),
                "current_price": _safe_float(entry.get("current_price")),
                "target_mean": _safe_float(entry.get("target_mean")),
                "target_low": _safe_float(entry.get("target_low")),
                "target_high": _safe_float(entry.get("target_high")),
                "upside_pct": _safe_float(entry.get("upside_pct")),
                "source": local_source or "Local research snapshot",
                "links": _external_links(sym),
            })
            continue

        rec = _fetch_yf_consensus(sym)
        if rec["status"] == "live":
            live_count += 1
        elif rec["status"] == "offline":
            offline_count += 1
        rows.append(rec)

    if live_count > 0:
        feed_mode = "live"
        source_label = "Aggregated third-party analyst consensus via Yahoo Finance (yfinance)"
        as_of = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    elif local_count > 0:
        feed_mode = "snapshot"
        source_label = local_source or "Local research snapshot"
        as_of = local_as_of
    elif offline_count > 0:
        feed_mode = "offline"
        source_label = "Live consensus feed unreachable (offline mode)"
        as_of = None
    else:
        feed_mode = "none"
        source_label = "No analyst-covered individual stocks in holdings"
        as_of = None

    return {
        "rows": rows,
        "feed_mode": feed_mode,
        "source": source_label,
        "as_of": as_of,
        "disclaimer": (
            "Third-party analyst consensus is shown strictly for informational reference. "
            "RiskLens is an analysis tool, not a SEBI-registered Investment Adviser or Research Analyst, "
            "and does not issue buy/sell recommendations. Final decisions rest solely with the portfolio manager."
        ),
    }

"""Optional one-time helper to save basic NSE stock ratios & dividend yields locally.

Uses free `yfinance` — NO API key required. Run manually when online:
    python scripts/download_fundamentals.py
"""
import json
from datetime import date
from pathlib import Path
import pandas as pd
import yfinance as yf

DATA = Path(__file__).resolve().parent.parent / "data"
OUT = DATA / "fundamentals.json"


def _round_or_none(val, digits=2):
    try:
        if val is None or pd.isna(val):
            return None
        return round(float(val), digits)
    except Exception:
        return None


def main():
    universe = pd.read_csv(DATA / "universe.csv")["symbol"].tolist()
    symbols = {}
    for sym in universe:
        if sym in ("GOLDBEES.NS",):
            continue
        try:
            info = yf.Ticker(sym).info or {}
            div_yield = info.get("dividendYield")
            # yfinance sometimes returns fraction (0.014) or pct (1.4)
            if div_yield is not None and 0 < div_yield < 0.25:
                div_yield = div_yield * 100
            roe = info.get("returnOnEquity")
            if roe is not None:
                roe = roe * 100
            mcap = info.get("marketCap")
            symbols[sym] = {
                "pe": _round_or_none(info.get("trailingPE"), 1),
                "pb": _round_or_none(info.get("priceToBook"), 2),
                "roe_pct": _round_or_none(roe, 1),
                "debt_to_equity": _round_or_none(info.get("debtToEquity"), 1),
                "dividend_yield_pct": _round_or_none(div_yield, 2),
                "market_cap_cr": _round_or_none(mcap / 1e7 if mcap else None, 0),
                "last_price": _round_or_none(info.get("currentPrice") or info.get("regularMarketPrice"), 2),
            }
            print("Saved:", sym)
        except Exception as e:
            print(f"Skipped {sym}: {e}")

    payload = {
        "as_of": str(date.today()),
        "source": "Yahoo Finance (yfinance, free local snapshot)",
        "symbols": symbols,
    }
    OUT.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {len(symbols)} symbols to {OUT}")


if __name__ == "__main__":
    main()

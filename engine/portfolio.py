import csv, io, math
from pathlib import Path
import pandas as pd

DATA = Path(__file__).parent / "data"
latest = pd.read_csv(DATA / "monthly_prices.csv", index_col=0).ffill().iloc[-1]

def parse_portfolio(text):
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    if not {"symbol", "asset_class", "quantity", "value"} <= set(reader.fieldnames or []):
        return {"holdings": [], "total": 0,
                "errors": ["Columns needed: symbol, asset_class, quantity, value"]}

    holdings, errors = [], []
    for n, row in enumerate(reader, start=2):
        symbol = (row["symbol"] or "").strip().upper()
        kind = (row["asset_class"] or "").strip().lower()
        try:
            if kind not in ("equity", "debt", "gold", "cash"):
                raise ValueError("asset class must be equity, debt, gold or cash")
            if kind == "equity" and (symbol not in latest or symbol == "GOLDBEES.NS"):
                raise ValueError(f"unknown stock symbol '{symbol}'")
            if row["value"]:
                value = float(row["value"])
            elif symbol in latest:
                value = float(row["quantity"] or 0) * float(latest[symbol])
            else:
                raise ValueError("enter a value")
            if not math.isfinite(value) or value <= 0:
                raise ValueError("amount must be more than zero")
            holdings.append({"symbol": symbol, "asset_class": kind, "value": round(value, 2)})
        except ValueError as e:
            errors.append(f"Row {n}: {e}")

    return {"holdings": holdings, "errors": errors,
            "total": round(sum(h["value"] for h in holdings), 2)}
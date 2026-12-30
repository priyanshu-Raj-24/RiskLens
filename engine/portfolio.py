import csv
import io
import math
from pathlib import Path
import pandas as pd

DATA = Path(__file__).parent / "data"
latest = pd.read_csv(DATA / "monthly_prices.csv", index_col=0).ffill().iloc[-1]
REQUIRED = {"symbol", "asset_class", "quantity", "value"}


def parse_portfolio(text):
    if not text or not text.strip():
        return {"holdings": [], "total": 0, "errors": ["CSV file is empty"]}

    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    raw_fields = reader.fieldnames or []
    field_map = {f.strip().lower(): f for f in raw_fields if f is not None}
    if not REQUIRED <= set(field_map):
        return {
            "holdings": [],
            "total": 0,
            "errors": ["Columns needed: symbol, asset_class, quantity, value"],
        }

    def get(row, col):
        return (row.get(field_map[col]) or "").strip()

    holdings, errors = [], []
    for n, row in enumerate(reader, start=2):
        # Skip completely blank lines
        if not any((v or "").strip() for v in row.values() if isinstance(v, str)):
            continue

        symbol = get(row, "symbol").upper()
        kind = get(row, "asset_class").lower()
        val_raw = get(row, "value").replace(",", "").replace("₹", "")
        qty_raw = get(row, "quantity").replace(",", "")

        try:
            if kind not in ("equity", "debt", "gold", "cash"):
                raise ValueError("asset class must be equity, debt, gold or cash")
            if kind == "equity":
                if symbol == "GOLDBEES.NS":
                    raise ValueError(f"unknown stock symbol '{symbol}'")
                if symbol not in latest:
                    # On-demand lookup for any NSE stock not in the base CSV
                    try:
                        from health_score import monthly, SECTORS
                        from replay import crash
                        from market_store import ensure_symbol_loaded, normalize_symbol

                        norm = normalize_symbol(symbol)
                        if not norm:
                            raise ValueError(f"unknown stock symbol '{symbol}'")
                        if norm not in latest:
                            ensure_symbol_loaded(norm, monthly, crash, SECTORS, latest)
                        symbol = norm
                    except Exception:
                        raise ValueError(f"unknown stock symbol '{symbol}'")

            if val_raw:
                try:
                    value = float(val_raw)
                except ValueError:
                    raise ValueError(f"invalid value '{val_raw}'")
            elif qty_raw:
                if symbol not in latest:
                    raise ValueError(f"enter a value (no saved price for '{symbol or kind}')")
                try:
                    qty = float(qty_raw)
                except ValueError:
                    raise ValueError(f"invalid quantity '{qty_raw}'")
                if not math.isfinite(qty) or qty <= 0:
                    raise ValueError("quantity must be more than zero")
                value = qty * float(latest[symbol])
            else:
                raise ValueError("enter a quantity or value")

            if not math.isfinite(value) or value <= 0:
                raise ValueError("amount must be more than zero")

            holdings.append({"symbol": symbol, "asset_class": kind, "value": round(value, 2)})
        except ValueError as e:
            errors.append(f"Row {n}: {e}")

    if not holdings and not errors:
        errors.append("No holdings found in CSV")

    return {
        "holdings": holdings,
        "errors": errors,
        "total": round(sum(h["value"] for h in holdings), 2),
    }

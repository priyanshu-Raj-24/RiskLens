from pathlib import Path
import pandas as pd

DATA = Path(__file__).parent / "data"
crash = pd.read_csv(DATA / "march_2020.csv", index_col=0).ffill()
BENCHMARK_SYMBOL = "NIFTYBEES.NS"
GOLD_SYMBOL = "GOLDBEES.NS"


def has_crash_data(symbol):
    return symbol in crash.columns and pd.notna(crash[symbol].iloc[0])


def drawdown_series(value_series):
    return (1 - value_series / value_series.cummax()) * 100


def replay_portfolio(holdings, allowed_symbols=None):
    """Replay peak-to-trough fall from 1 Jan to 31 Mar 2020.

    Debt and cash stay flat; gold uses GOLDBEES.NS.
    If allowed_symbols is provided, only those equity symbols are treated as covered
    so compared portfolios use the same covered set where possible.
    If portfolio coverage is below 80%, fall is None (not enough data).
    """
    h = pd.DataFrame(holdings)
    if h.empty:
        return {
            "fall": 0.0,
            "fall_raw": 0.0,
            "coverage": 100.0,
            "missing_2020": [],
            "not_enough_data": False,
            "dates": [str(d)[:10] for d in crash.index],
            "drawdown": [0.0] * len(crash.index),
        }

    total = float(h.value.sum())
    if total <= 0:
        raise ValueError("Nothing left to replay after emergency cash")

    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    gold = float(h[h.asset_class == "gold"].value.sum())
    flat = float(h[h.asset_class.isin(["cash", "debt"])].value.sum())

    missing_2020 = sorted(
        s for s in eq.index if not has_crash_data(s)
    )
    if allowed_symbols is None:
        covered_symbols = [s for s in eq.index if has_crash_data(s)]
    else:
        covered_symbols = [s for s in eq.index if s in allowed_symbols and has_crash_data(s)]

    covered_eq = eq.loc[covered_symbols] if covered_symbols else pd.Series(dtype=float)
    eq_total = float(eq.sum())
    covered_eq_total = float(covered_eq.sum())

    gold_covered = has_crash_data(GOLD_SYMBOL) if gold > 0 else True
    covered_gold = gold if gold_covered else 0.0

    coverage = (covered_eq_total + covered_gold + flat) / total * 100
    not_enough_data = (eq_total > 0 and coverage < 80.0) or (eq_total > 0 and covered_eq_total == 0)

    if not_enough_data:
        return {
            "fall": None,
            "fall_raw": None,
            "coverage": round(coverage, 1),
            "missing_2020": missing_2020,
            "not_enough_data": True,
            "dates": [str(d)[:10] for d in crash.index],
            "drawdown": None,
        }

    moving = {}
    if eq_total > 0 and covered_eq_total > 0:
        # Reweight covered equity holdings to represent full equity slice
        scale = eq_total / covered_eq_total
        for symbol, amount in covered_eq.items():
            moving[symbol] = float(amount) * scale
    if covered_gold > 0:
        moving[GOLD_SYMBOL] = covered_gold

    value = pd.Series(total, index=crash.index, dtype=float)
    for symbol, amount in moving.items():
        value += amount * (crash[symbol] / crash[symbol].iloc[0] - 1)

    dd = drawdown_series(value)
    fall_raw = float(dd.max())
    return {
        "fall": round(fall_raw, 1),
        "fall_raw": fall_raw,
        "coverage": round(coverage, 1),
        "missing_2020": missing_2020,
        "not_enough_data": False,
        "dates": [str(d)[:10] for d in crash.index],
        "drawdown": [round(float(x), 2) for x in dd],
    }


def benchmark_replay():
    if not has_crash_data(BENCHMARK_SYMBOL):
        return None
    s = crash[BENCHMARK_SYMBOL]
    dd = drawdown_series(s)
    fall_raw = float(dd.max())
    return {
        "symbol": BENCHMARK_SYMBOL,
        "label": "Nifty 50 ETF (NIFTYBEES.NS) — proxy",
        "fall": round(fall_raw, 1),
        "fall_raw": fall_raw,
        "dates": [str(d)[:10] for d in crash.index],
        "drawdown": [round(float(x), 2) for x in dd],
    }


def march_2020_text(before_raw, after_raw, before_round, after_round,
                    equity_share, target_equity, tolerance):
    """Select exact PDF screen text comparing unrounded values; neutral if rounded tie."""
    if before_raw is None or after_raw is None:
        return "March 2020 replay: not enough data (under 80% coverage)."

    if before_round == after_round:
        text = f"March 2020 fall: {before_round}% before, {after_round}% after."
    elif equity_share > target_equity and after_raw < before_raw:
        text = (
            f"In March 2020 your current mix would have fallen {before_round}%. "
            f"The new mix would have fallen {after_round}%."
        )
    elif equity_share < target_equity and after_raw > before_raw:
        text = (
            f"This fix adds stocks to reach your {target_equity}% target, so it would have "
            f"fallen more in March 2020: {after_round}% against {before_round}%. "
            "That is the cost of taking more risk, not added safety. "
            "If you cannot accept it, retake the risk questions."
        )
    elif after_raw > before_raw:
        text = (
            f"The new mix would have fallen more in March 2020: {after_round}% against "
            f"{before_round}%. The stock changes did not help in this period."
        )
    else:
        text = f"March 2020 fall: {before_round}% before, {after_round}% after."

    if after_raw > tolerance:
        text += f" This is more than the {tolerance}% you said you accept."
    return text

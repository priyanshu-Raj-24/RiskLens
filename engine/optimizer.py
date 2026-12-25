import cvxpy as cp
import numpy as np
import pandas as pd
from sklearn.covariance import LedoitWolf

from health_score import (
    health_score,
    look_through,
    benchmark_stats,
    ETFS,
    SECTORS,
    ETF_AS_OF,
    DATA_AS_OF,
    DATA_SOURCE,
    monthly,
)
from replay import has_crash_data, benchmark_replay, march_2020_text


def solve(goal, limits):
    problem = cp.Problem(goal, limits)
    problem.solve(solver=cp.CLARABEL)
    if problem.status not in ("optimal", "optimal_inaccurate"):
        raise ValueError("Optimizer could not find a solution")
    return float(problem.value)


def returns_of(symbols):
    r = monthly[symbols].pct_change(fill_method=None).iloc[1:]
    short = [s for s in symbols if r[s].count() < 36]
    if short:
        raise ValueError(f"Cannot optimize: under 36 months of prices for {', '.join(short)}")
    aligned = r.dropna()
    if len(aligned) < 36:
        raise ValueError("Cannot optimize: fewer than 36 common months of price data")
    zero_var = [s for s in symbols if aligned[s].std() == 0]
    if zero_var:
        raise ValueError(f"Cannot optimize: zero-variance prices for {', '.join(zero_var)}")
    return aligned


def optimize(held):
    """Minimum-variance optimizer over held stocks plus equity index ETFs.

    Relaxes constraints only as far as needed, in PDF order:
    ETF cap -> sector limit -> N >= 12 -> stock limit (15%).
    """
    symbols = sorted(set(held) | set(ETFS))
    exposure = pd.DataFrame({s: look_through({s: 1.0}) for s in symbols}).fillna(0)
    w = cp.Variable(len(symbols), nonneg=True)
    look = exposure.values @ w  # company weights after ETF look-through
    base = [cp.sum(w) == 1]
    etf_idx = [i for i, s in enumerate(symbols) if s in ETFS]
    etf_w = cp.sum(w[etf_idx])
    sectors = pd.Series(exposure.index.map(SECTORS))
    groups = [np.flatnonzero(sectors == name) for name in sectors.unique()]

    # Solve feasible bounds from highest priority (stock limit) to lowest (ETF cap)
    # so ETF cap relaxes first, then sector, then N, then stock limit.
    t = cp.Variable()
    stock = max(0.15, solve(cp.Minimize(t), base + [look <= t]) + 1e-5)
    limits = base + [look <= stock]

    spread = max(1 / 12, solve(cp.Minimize(cp.sum_squares(look)), limits) + 1e-5)
    limits.append(cp.sum_squares(look) <= spread)

    s = cp.Variable()
    lowest_sector = solve(cp.Minimize(s), limits + [cp.sum(look[g]) <= s for g in groups])
    sector = max(0.30, lowest_sector + 1e-4)
    limits += [cp.sum(look[g]) <= sector for g in groups]

    has_stocks = any(x not in ETFS for x in held)
    etf_cap = 1.0
    if has_stocks:
        etf_cap = max(0.40, solve(cp.Minimize(etf_w), limits) + 1e-4)
        limits.append(etf_w <= etf_cap)

    cov = LedoitWolf().fit(returns_of(symbols)).covariance_ * 12
    solve(cp.Minimize(cp.quad_form(w, cp.psd_wrap(cov))), limits)

    relaxed = []
    if has_stocks and etf_cap > 0.401:
        relaxed.append(f"ETF limit raised to {etf_cap:.0%}")
    if sector > 0.301:
        relaxed.append(f"Sector limit raised to {sector:.0%}")
    if spread > 1 / 12 + 1e-4:
        relaxed.append(f"N lowered to {1 / spread:.1f}")
    if stock > 0.151:
        relaxed.append(f"Stock limit raised to {stock:.0%}")

    weights = np.clip(w.value, 0, None)
    return pd.Series(weights / weights.sum(), index=symbols), relaxed


def stats(holdings, cash):
    h = pd.DataFrame(holdings)
    total = float(h.value.sum()) - float(cash)
    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    moving = eq.to_dict()
    gold = float(h[h.asset_class == "gold"].value.sum())
    if gold:
        moving["GOLDBEES.NS"] = gold

    vol = None
    vol_note = ""
    if not moving:
        vol = 0.0
    else:
        try:
            w = np.array(list(moving.values())) / total
            cov = LedoitWolf().fit(returns_of(list(moving))).covariance_
            vol = round(float(np.sqrt(w @ cov @ w * 12) * 100), 1)
        except ValueError as e:
            vol_note = str(e)

    largest = float(look_through(eq).max() / total * 100) if len(eq) else 0.0
    return {
        "volatility": vol,
        "volatility_note": vol_note,
        "largest": round(largest, 1),
        "equity_share": round(float(eq.sum() / total * 100), 1),
    }


def _asset_totals(holdings):
    totals = {"equity": 0.0, "debt": 0.0, "gold": 0.0, "cash": 0.0}
    for h in holdings:
        totals[h["asset_class"]] += float(h["value"])
    return totals


def rebalance(holdings, profile, cash):
    # Pre-compute remaining holdings after reserving cash from cash, then debt
    h = pd.DataFrame(holdings)
    other = {k: float(h[h.asset_class == k].value.sum()) for k in ("cash", "debt", "gold")}
    reserve = float(cash)
    for k in ("cash", "debt"):
        used = min(reserve, other[k])
        other[k] -= used
        reserve -= used

    old = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    total = float(old.sum()) + sum(other.values())
    if total <= 0:
        raise ValueError("Nothing left to rebalance after emergency cash")

    equity = total * profile["target_equity"] / 100.0
    new, relaxed = pd.Series(dtype=float), []
    if equity > 0:
        weights, relaxed = optimize(list(old.index))
        new = weights * equity

    rest, pool = total - equity, sum(other.values())
    mix = (
        {k: rest * v / pool for k, v in other.items()}
        if pool > 0
        else {"cash": 0.0, "debt": rest, "gold": 0.0}
    )

    def build(stocks):
        rows = [
            {"symbol": s, "asset_class": "equity", "value": float(v)}
            for s, v in stocks.items()
            if v >= 1
        ]
        return rows + [
            {"symbol": "", "asset_class": k, "value": float(v)}
            for k, v in mix.items()
            if v >= 1
        ]

    after = build(new)
    if len(old) > 0:
        middle_stocks = old / old.sum() * equity
    elif equity > 0:
        # PDF Section 9: use Nifty 50 ETF when user has no current equity
        middle_stocks = pd.Series({"NIFTYBEES.NS": equity})
    else:
        middle_stocks = pd.Series(dtype=float)
    middle = build(middle_stocks)

    # First pass replay check: if any compared portfolio has <80% 2020 coverage,
    # exclude Crash fit and spread its weight across other applicable parts for all.
    before_probe = health_score(holdings, profile, cash)
    middle_probe = health_score(middle, profile, 0)
    after_probe = health_score(after, profile, 0)

    exclude_crash = (
        before_probe["not_enough_data"]
        or middle_probe["not_enough_data"]
        or after_probe["not_enough_data"]
    )

    # Shared covered equity symbol set where possible (PDF Section 7)
    before_eq_set = {s for s in old.index if has_crash_data(s)}
    after_eq_set = {s for s in new.index if has_crash_data(s)}
    common_eq = before_eq_set & after_eq_set if (before_eq_set and after_eq_set) else None

    if exclude_crash or common_eq is None:
        before = health_score(holdings, profile, cash, force_exclude_crash=exclude_crash)
        middle_res = health_score(middle, profile, 0, force_exclude_crash=exclude_crash)
        after_res = health_score(after, profile, 0, force_exclude_crash=exclude_crash)
    else:
        # Re-check coverage when restricted to common_eq; fall back to own covered set if common <80%
        b_common = health_score(
            holdings, profile, cash,
            force_exclude_crash=exclude_crash,
            allowed_crash_symbols=common_eq,
        )
        a_common = health_score(
            after, profile, 0,
            force_exclude_crash=exclude_crash,
            allowed_crash_symbols=common_eq,
        )
        if not b_common["not_enough_data"] and not a_common["not_enough_data"]:
            before = b_common
            after_res = a_common
            middle_res = health_score(
                middle, profile, 0,
                force_exclude_crash=exclude_crash,
                allowed_crash_symbols=common_eq,
            )
        else:
            before = before_probe
            middle_res = middle_probe
            after_res = after_probe

    # Individual rupee trades
    trades = {
        s: float(new.get(s, 0.0) - old.get(s, 0.0))
        for s in old.index.union(new.index)
    }
    trades.update({k: float(mix[k] - other[k]) for k in mix})
    trades = {k: round(v) for k, v in trades.items() if abs(v) >= 1}

    # Grouped asset-class rupee buy/sell amounts
    before_totals = {
        "equity": float(old.sum()),
        "debt": other["debt"],
        "gold": other["gold"],
        "cash": other["cash"],
    }
    after_totals = _asset_totals(after)
    asset_trades = {
        k: round(after_totals[k] - before_totals[k])
        for k in ("equity", "debt", "gold", "cash")
    }

    # After equity weights (% of equity slice)
    after_equity_weights = {}
    if equity > 0 and len(new) > 0:
        kept_new = {s: float(v) for s, v in new.items() if v >= 1}
        eq_sum = sum(kept_new.values())
        after_equity_weights = {
            s: round(v / eq_sum * 100, 1)
            for s, v in sorted(kept_new.items(), key=lambda x: x[1], reverse=True)
        }

    # Step 3 check: detect whether score improved & which sub-scores fell
    no_equity_comparison = not before["has_equity"] or not after_res["has_equity"]
    score_improved = None
    if not no_equity_comparison and before["score"] is not None and after_res["score"] is not None:
        score_improved = after_res["score"] > before["score"]

    fell_subscores = []
    for k in before["subscores"]:
        if k in after_res["subscores"] and after_res["subscores"][k] < before["subscores"][k]:
            fell_subscores.append({
                "name": k,
                "before": before["subscores"][k],
                "after": after_res["subscores"][k],
            })

    st_before = stats(holdings, cash)
    st_middle = stats(middle, 0)
    st_after = stats(after, 0)

    # March 2020 text & split (equity share vs stock weights)
    if before["fall_raw"] is not None and middle_res["fall_raw"] is not None and after_res["fall_raw"] is not None:
        eq_share_change = round(middle_res["fall_raw"] - before["fall_raw"], 1)
        stock_weights_change = round(after_res["fall_raw"] - middle_res["fall_raw"], 1)
    else:
        eq_share_change = None
        stock_weights_change = None

    m2020_text = march_2020_text(
        before["fall_raw"],
        after_res["fall_raw"],
        before["fall"],
        after_res["fall"],
        st_before["equity_share"],
        profile["target_equity"],
        profile["tolerance"],
    )

    after_exceeds_warning = ""
    if after_res["fall_raw"] is not None and after_res["fall_raw"] > profile["tolerance"]:
        after_exceeds_warning = (
            f"Even this mix fell {after_res['fall']}% in March 2020, more than the "
            f"{profile['tolerance']}% you said you accept."
        )

    bench_rep = benchmark_replay()

    return {
        "trades": trades,
        "asset_trades": asset_trades,
        "after_equity_weights": after_equity_weights,
        "relaxed": relaxed,
        "before": before,
        "middle": middle_res,
        "after": after_res,
        "stats": {"before": st_before, "middle": st_middle, "after": st_after},
        "no_equity_comparison": no_equity_comparison,
        "score_improved": score_improved,
        "fell_subscores": fell_subscores,
        "equity_share_change": eq_share_change,
        "stock_weights_change": stock_weights_change,
        "march_2020_text": m2020_text,
        "after_exceeds_warning": after_exceeds_warning,
        "benchmark": benchmark_stats(),
        "benchmark_drawdown": bench_rep["drawdown"] if bench_rep else None,
        "etf_as_of": ETF_AS_OF,
        "as_of": DATA_AS_OF,
        "data_source": DATA_SOURCE,
    }

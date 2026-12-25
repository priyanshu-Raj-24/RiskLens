import cvxpy as cp
import numpy as np
import pandas as pd
from sklearn.covariance import LedoitWolf

from health_score import ETFS, SECTORS, monthly
from optimizer import returns_of


def overlap_and_lookthrough(holdings):
    """Compute asset mix, top-10 look-through equity stocks, and direct↔ETF overlap."""
    h = pd.DataFrame(holdings) if holdings else pd.DataFrame(columns=["symbol", "asset_class", "value"])
    asset_values = {k: 0.0 for k in ("equity", "debt", "gold", "cash")}
    for _, row in h.iterrows():
        k = row["asset_class"]
        if k in asset_values:
            asset_values[k] += float(row["value"])
    total = sum(asset_values.values())
    asset_mix = {
        k: {
            "value": round(v, 0),
            "pct": round(v / total * 100, 1) if total > 0 else 0.0,
        }
        for k, v in asset_values.items()
    }

    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum() if not h.empty else pd.Series(dtype=float)
    eq_total = float(eq.sum())
    if eq_total <= 0:
        return {
            "has_equity": False,
            "asset_mix": asset_mix,
            "top_lookthrough": [],
            "direct_etf_overlaps": [],
            "etf_pair_overlaps": [],
            "held_etfs": [],
        }

    direct_vals = {}
    etf_vals = {}
    etf_sources = {}
    held_etfs = []

    for sym, val in eq.items():
        val = float(val)
        if sym in ETFS:
            held_etfs.append(sym)
            for const, w in ETFS[sym].items():
                add = val * float(w)
                etf_vals[const] = etf_vals.get(const, 0.0) + add
                etf_sources.setdefault(const, set()).add(sym)
        else:
            direct_vals[sym] = direct_vals.get(sym, 0.0) + val

    all_syms = set(direct_vals) | set(etf_vals)
    rows = []
    overlaps = []
    for sym in all_syms:
        d_val = direct_vals.get(sym, 0.0)
        e_val = etf_vals.get(sym, 0.0)
        tot_val = d_val + e_val
        entry = {
            "symbol": sym,
            "sector": SECTORS.get(sym, "Other"),
            "direct_pct": round(d_val / eq_total * 100, 1),
            "etf_pct": round(e_val / eq_total * 100, 1),
            "total_pct": round(tot_val / eq_total * 100, 1),
            "total_value": round(tot_val, 0),
            "exceeds_cap": bool(tot_val / eq_total * 100 > 15.05),
        }
        rows.append(entry)
        if d_val > 0 and e_val > 0:
            overlaps.append({
                **entry,
                "etfs": sorted(etf_sources.get(sym, set())),
            })

    rows.sort(key=lambda x: x["total_pct"], reverse=True)
    overlaps.sort(key=lambda x: x["total_pct"], reverse=True)

    # Pairwise ETF constituent overlap (sum of min weights for common stocks)
    etf_pair_overlaps = []
    etf_names = sorted(ETFS.keys())
    for i in range(len(etf_names)):
        for j in range(i + 1, len(etf_names)):
            a, b = etf_names[i], etf_names[j]
            wa, wb = ETFS[a], ETFS[b]
            common = sorted(set(wa.index) & set(wb.index))
            ov_pct = float(sum(min(float(wa[s]), float(wb[s])) for s in common) * 100)
            etf_pair_overlaps.append({
                "etf_a": a,
                "etf_b": b,
                "common_stocks": len(common),
                "overlap_pct": round(ov_pct, 1),
                "both_held": bool(a in held_etfs and b in held_etfs),
            })

    return {
        "has_equity": True,
        "asset_mix": asset_mix,
        "top_lookthrough": rows[:10],
        "direct_etf_overlaps": overlaps[:10],
        "etf_pair_overlaps": etf_pair_overlaps,
        "held_etfs": sorted(held_etfs),
    }


def _solve_min_var_for_return(mu, cov, target_ret=None):
    n = len(mu)
    w = cp.Variable(n, nonneg=True)
    cons = [cp.sum(w) == 1]
    if target_ret is not None:
        cons.append(mu @ w >= target_ret)
    prob = cp.Problem(cp.Minimize(cp.quad_form(w, cp.psd_wrap(cov))), cons)
    prob.solve(solver=cp.CLARABEL)
    if prob.status not in ("optimal", "optimal_inaccurate") or w.value is None:
        return None
    wv = np.clip(w.value, 0, None)
    wv = wv / wv.sum()
    return wv


def efficient_frontier(held_symbols, after_weights_dict, before_weights_dict=None):
    """Compute historical long-only efficient frontier over the equity universe.

    NOTE: Historical in-sample mean/covariance only — NOT a forecast.
    """
    candidates = sorted(set(held_symbols) | set(ETFS))
    try:
        r = returns_of(candidates)
    except ValueError as e:
        return {"available": False, "reason": str(e)}

    if len(candidates) < 2:
        return {"available": False, "reason": "Need at least 2 equity assets for a frontier chart."}

    cov = LedoitWolf().fit(r).covariance_ * 12
    mu = r.mean().values * 12

    gmv_w = _solve_min_var_for_return(mu, cov, target_ret=None)
    if gmv_w is None:
        return {"available": False, "reason": "Could not compute minimum-variance anchor."}

    gmv_ret = float(mu @ gmv_w)
    max_ret = float(np.max(mu))
    targets = np.linspace(gmv_ret, max_ret * 0.99, 14)

    curve = []
    for t in targets:
        wv = _solve_min_var_for_return(mu, cov, target_ret=float(t))
        if wv is None:
            continue
        vol = float(np.sqrt(wv @ cov @ wv) * 100)
        ret = float((mu @ wv) * 100)
        curve.append({"vol": round(vol, 2), "ret": round(ret, 2)})

    # Marker points (using same historical covariance & mean)
    markers = []

    def add_marker(label, color, weights_map):
        if not weights_map:
            return
        total = sum(weights_map.values())
        if total <= 0:
            return
        wv = np.array([weights_map.get(s, 0.0) / total for s in candidates])
        vol = float(np.sqrt(wv @ cov @ wv) * 100)
        ret = float((mu @ wv) * 100)
        markers.append({"label": label, "color": color, "vol": round(vol, 2), "ret": round(ret, 2)})

    if before_weights_dict:
        add_marker("Before (your equity mix)", "#dc2626", before_weights_dict)
    elif held_symbols:
        counts = {}
        for s in held_symbols:
            counts[s] = counts.get(s, 0.0) + 1.0
        add_marker("Before (equal-weighted held)", "#dc2626", counts)

    if after_weights_dict:
        add_marker("After (optimized equity)", "#16a34a", after_weights_dict)

    if "NIFTYBEES.NS" in candidates:
        add_marker("Nifty 50 ETF (proxy)", "#64748b", {"NIFTYBEES.NS": 1.0})

    return {
        "available": True,
        "curve": curve,
        "markers": markers,
        "months": int(len(r)),
        "note": "In-sample historical return vs volatility (Ledoit-Wolf shrinkage). Not a forecast.",
    }


def _series_metrics(index_series):
    rets = index_series.pct_change().dropna()
    vol = float(rets.std() * np.sqrt(12) * 100) if len(rets) > 1 else 0.0
    dd = (1 - index_series / index_series.cummax()) * 100
    max_dd = float(dd.max())
    total_ret = float((index_series.iloc[-1] / index_series.iloc[0] - 1) * 100)
    return {
        "realized_vol": round(vol, 1),
        "max_drawdown": round(max_dd, 1),
        "total_return": round(total_ret, 1),
    }


def _solve_capped_minvar(cov, symbols, etf_set):
    """Fast long-only min-variance solve for walk-forward step (40% ETF cap if stocks present)."""
    n = len(symbols)
    w = cp.Variable(n, nonneg=True)
    cons = [cp.sum(w) == 1]
    etf_idx = [i for i, s in enumerate(symbols) if s in etf_set]
    has_stocks = any(s not in etf_set for s in symbols)
    if has_stocks and len(symbols) >= 4:
        cons.append(cp.sum(w[etf_idx]) <= 0.40)
    prob = cp.Problem(cp.Minimize(cp.quad_form(w, cp.psd_wrap(cov))), cons)
    prob.solve(solver=cp.CLARABEL)
    if prob.status not in ("optimal", "optimal_inaccurate") or w.value is None:
        return np.ones(n) / n
    wv = np.clip(w.value, 0, None)
    return wv / wv.sum()


def walk_forward_backtest(holdings, profile):
    """Expanding-window out-of-sample backtest (36+ months train, quarterly rebalance).

    Evaluates realized returns strictly on future months never seen by the optimizer.
    """
    h = pd.DataFrame(holdings) if holdings else pd.DataFrame(columns=["symbol", "asset_class", "value"])
    if h.empty:
        return {"available": False, "reason": "No holdings to backtest."}

    total = float(h.value.sum())
    if total <= 0:
        return {"available": False, "reason": "Portfolio value is zero."}

    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    gold_val = float(h[h.asset_class == "gold"].value.sum())
    flat_val = float(h[h.asset_class.isin(["cash", "debt"])].value.sum())
    held_eq = list(eq.index)
    universe = sorted(set(held_eq) | set(ETFS) | ({"GOLDBEES.NS"} if gold_val > 0 else set()))

    try:
        r = returns_of(universe)
    except ValueError as e:
        return {"available": False, "reason": str(e)}

    if len(r) < 42:
        return {
            "available": False,
            "reason": f"Need at least 42 common monthly returns for walk-forward testing (have {len(r)}).",
        }

    train_end = 36
    test_r = r.iloc[train_end:]
    eq_symbols = sorted(set(held_eq) | set(ETFS))
    etf_set = set(ETFS)

    # Static "before" portfolio weights across full portfolio (debt/cash return = 0%)
    before_w = {s: float(eq.get(s, 0.0)) / total for s in eq_symbols}
    before_gold_w = gold_val / total

    target_eq_share = profile["target_equity"] / 100.0
    other_pool = gold_val + flat_val
    after_gold_w = (1.0 - target_eq_share) * (gold_val / other_pool) if other_pool > 0 else 0.0

    # Walk forward: refit min-variance strictly on past returns every 3 months
    current_eq_w = None
    before_rets = []
    after_rets = []
    bench_rets = []

    for step_idx in range(len(test_r)):
        t = train_end + step_idx
        if step_idx % 3 == 0:
            past = r[eq_symbols].iloc[:t]
            cov = LedoitWolf().fit(past).covariance_ * 12
            current_eq_w = _solve_capped_minvar(cov, eq_symbols, etf_set)

        row = test_r.iloc[step_idx]
        g_ret = float(row["GOLDBEES.NS"]) if "GOLDBEES.NS" in row else 0.0

        b_ret = sum(before_w[s] * float(row[s]) for s in eq_symbols) + before_gold_w * g_ret
        a_eq_ret = float(np.dot(current_eq_w, row[eq_symbols].values))
        a_ret = target_eq_share * a_eq_ret + after_gold_w * g_ret

        before_rets.append(b_ret)
        after_rets.append(a_ret)
        bench_rets.append(float(row["NIFTYBEES.NS"]))

    dates = [str(d)[:7] for d in test_r.index]

    def to_index(rets):
        arr = [100.0]
        for x in rets:
            arr.append(arr[-1] * (1.0 + x))
        return pd.Series(arr)

    b_idx = to_index(before_rets)
    a_idx = to_index(after_rets)
    m_idx = to_index(bench_rets)
    start_label = str(r.index[train_end - 1])[:7]
    plot_dates = [start_label] + dates

    return {
        "available": True,
        "dates": plot_dates,
        "before_index": [round(float(x), 2) for x in b_idx],
        "after_index": [round(float(x), 2) for x in a_idx],
        "benchmark_index": [round(float(x), 2) for x in m_idx],
        "metrics": {
            "before": _series_metrics(b_idx),
            "after": _series_metrics(a_idx),
            "benchmark": _series_metrics(m_idx),
        },
        "window_note": (
            f"Expanding window ({train_end}+ months train), quarterly rebalance, "
            f"out-of-sample {dates[0]} to {dates[-1]} ({len(dates)} months). "
            "Debt/cash held flat (0% return assumption)."
        ),
    }


def _asset_risk_stats(ret_series, bench_series, rf_annual=0.06):
    aligned = pd.concat([ret_series, bench_series], axis=1).dropna()
    if len(aligned) < 12:
        return None
    r = aligned.iloc[:, 0]
    m = aligned.iloc[:, 1]
    vol = float(r.std() * np.sqrt(12) * 100)
    idx = (1 + r).cumprod()
    idx = pd.concat([pd.Series([1.0]), idx.reset_index(drop=True)])
    max_dd = float(((1 - idx / idx.cummax()) * 100).max())
    var_m = float(np.var(m.values, ddof=1))
    beta = float(np.cov(r.values, m.values, ddof=1)[0, 1] / var_m) if var_m > 0 else 0.0
    rf_m = rf_annual / 12.0
    excess = r - rf_m
    ann_excess = float(excess.mean() * 12)
    ann_std = float(r.std() * np.sqrt(12))
    sharpe = ann_excess / ann_std if ann_std > 0 else 0.0
    downside = excess[excess < 0]
    down_std = float(np.sqrt(np.mean(downside.values ** 2)) * np.sqrt(12)) if len(downside) > 0 else 0.0
    sortino = ann_excess / down_std if down_std > 0 else 0.0
    return {
        "volatility": round(vol, 1),
        "max_drawdown": round(max_dd, 1),
        "beta": round(beta, 2),
        "sharpe": round(sharpe, 2),
        "sortino": round(sortino, 2),
    }


def risk_metrics_suite(holdings, rf_annual=0.06):
    """Compute portfolio & per-holding volatility, max drawdown, beta, Sharpe, Sortino."""
    h = pd.DataFrame(holdings) if holdings else pd.DataFrame(columns=["symbol", "asset_class", "value"])
    if h.empty or float(h.value.sum()) <= 0:
        return {"available": False, "reason": "No holdings to analyze."}

    total = float(h.value.sum())
    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    gold_val = float(h[h.asset_class == "gold"].value.sum())
    if eq.empty and gold_val <= 0:
        return {"available": False, "reason": "No equity or gold holdings for risk metrics."}

    all_rets = monthly.pct_change(fill_method=None).iloc[1:]
    bench = all_rets["NIFTYBEES.NS"].dropna()

    symbols = sorted(set(eq.index) | ({"GOLDBEES.NS"} if gold_val > 0 else set()))
    usable = [s for s in symbols if s in all_rets.columns and all_rets[s].count() >= 12]
    if not usable:
        return {"available": False, "reason": "Insufficient monthly price history."}

    common = all_rets[usable + (["NIFTYBEES.NS"] if "NIFTYBEES.NS" not in usable else [])].dropna()
    if len(common) < 12:
        return {"available": False, "reason": "Fewer than 12 common monthly returns."}

    # Portfolio monthly return series (debt/cash treated as 0% flat)
    p_ret = pd.Series(0.0, index=common.index)
    for s in usable:
        if s == "GOLDBEES.NS" and gold_val > 0 and s not in eq.index:
            w = gold_val / total
        else:
            w = float(eq.get(s, 0.0)) / total
        p_ret += w * common[s]

    b_ret = common["NIFTYBEES.NS"]
    p_stats = _asset_risk_stats(p_ret, b_ret, rf_annual)
    b_stats = _asset_risk_stats(b_ret, b_ret, rf_annual)

    # Top-3 look-through concentration
    top3_pct = 0.0
    if not eq.empty:
        lt = overlap_and_lookthrough(holdings)["top_lookthrough"]
        top3_pct = round(sum(r["total_pct"] for r in lt[:3]), 1)

    per_holding = []
    for s in usable:
        st = _asset_risk_stats(common[s], b_ret, rf_annual)
        if st:
            weight_pct = round(float(eq.get(s, gold_val if s == "GOLDBEES.NS" else 0.0)) / total * 100, 1)
            per_holding.append({"symbol": s, "weight_pct": weight_pct, **st})
    per_holding.sort(key=lambda x: x["volatility"], reverse=True)

    return {
        "available": True,
        "months": int(len(common)),
        "rf_rate_pct": round(rf_annual * 100, 1),
        "portfolio": {**p_stats, "top3_concentration": top3_pct},
        "benchmark": {"symbol": "NIFTYBEES.NS", "label": "Nifty 50 ETF (proxy)", **b_stats},
        "per_holding": per_holding,
    }


def correlation_matrix_data(holdings, max_assets=12):
    """Full Ledoit-Wolf pairwise correlation matrix + highest/lowest correlated pairs."""
    h = pd.DataFrame(holdings) if holdings else pd.DataFrame(columns=["symbol", "asset_class", "value"])
    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum().sort_values(ascending=False) if not h.empty else pd.Series(dtype=float)
    if len(eq) < 2:
        return {"available": False, "reason": "Need at least 2 equity holdings for a correlation matrix."}

    selected = list(eq.index[:max_assets])
    r = monthly[selected].pct_change(fill_method=None).iloc[1:]
    usable = [s for s in selected if r[s].count() >= 24]
    if len(usable) < 2:
        return {"available": False, "reason": "Fewer than 2 equity holdings have 24+ months of history."}

    aligned = r[usable].dropna()
    if len(aligned) < 24:
        return {"available": False, "reason": "Fewer than 24 common months of price data."}
    usable = [s for s in usable if aligned[s].std() > 0]
    if len(usable) < 2:
        return {"available": False, "reason": "Insufficient non-constant price history."}

    cov = LedoitWolf().fit(aligned[usable]).covariance_
    sd = np.sqrt(np.diag(cov))
    corr = cov / np.outer(sd, sd)
    corr = np.clip(corr, -1.0, 1.0)

    matrix = [[round(float(corr[i, j]), 2) for j in range(len(usable))] for i in range(len(usable))]
    pairs = []
    for i in range(len(usable)):
        for j in range(i + 1, len(usable)):
            pairs.append({
                "a": usable[i],
                "b": usable[j],
                "corr": round(float(corr[i, j]), 2),
            })

    moves_together = sorted(pairs, key=lambda x: x["corr"], reverse=True)[:5]
    moves_least = sorted(pairs, key=lambda x: x["corr"])[:5]

    return {
        "available": True,
        "symbols": usable,
        "matrix": matrix,
        "months": int(len(aligned)),
        "moves_together": moves_together,
        "moves_least": moves_least,
    }


def portfolio_history_backcast(holdings):
    """Backcast value of current portfolio mix vs Nifty 50 ETF over saved monthly history.

    NOTE: Static backcast of current holdings mix — NOT actual past account history.
    """
    h = pd.DataFrame(holdings) if holdings else pd.DataFrame(columns=["symbol", "asset_class", "value"])
    if h.empty or float(h.value.sum()) <= 0:
        return {"available": False, "reason": "No holdings for history backcast."}

    total = float(h.value.sum())
    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    gold_val = float(h[h.asset_class == "gold"].value.sum())
    flat_val = float(h[h.asset_class.isin(["cash", "debt"])].value.sum())

    all_syms = sorted(set(eq.index) | ({"GOLDBEES.NS"} if gold_val > 0 else set()) | {"NIFTYBEES.NS"})
    prices = monthly[all_syms].ffill()
    # Keep rows where NIFTYBEES and all held symbols with history exist
    valid_syms = [s for s in all_syms if prices[s].count() >= 12]
    sub = prices[valid_syms].dropna()
    if len(sub) < 6:
        return {"available": False, "reason": "Insufficient common price history for backcast."}

    norm = sub / sub.iloc[0]
    p_vals = pd.Series(flat_val, index=sub.index, dtype=float)
    covered_eq = 0.0
    for sym, amt in eq.items():
        if sym in valid_syms:
            p_vals += float(amt) * norm[sym]
            covered_eq += float(amt)
        else:
            p_vals += float(amt)
    if gold_val > 0:
        p_vals += gold_val * (norm["GOLDBEES.NS"] if "GOLDBEES.NS" in valid_syms else 1.0)

    # Scale ending point cleanly so the current total matches the user's portfolio value today
    scale = total / float(p_vals.iloc[-1])
    p_vals = p_vals * scale

    b_vals = norm["NIFTYBEES.NS"] * (total / float(norm["NIFTYBEES.NS"].iloc[-1]))
    dates = [str(d)[:10] for d in sub.index]

    return {
        "available": True,
        "dates": dates,
        "portfolio": [round(float(x), 0) for x in p_vals],
        "benchmark": [round(float(x), 0) for x in b_vals],
        "current_total": round(total, 0),
        "note": "Backcast of your current holdings mix over saved NSE history (debt/cash held flat). Not actual past account history.",
    }


def diversification_flow(holdings):
    """Build Portfolio -> Sector -> Holding Sankey flow using look-through equity weights."""
    lt_info = overlap_and_lookthrough(holdings)
    if not lt_info["has_equity"]:
        return {"available": False, "reason": "Not applicable (no equity holdings)."}

    rows = lt_info["top_lookthrough"]
    total_pct = sum(r["total_pct"] for r in rows)
    # Collapse remaining tiny constituents into "Other stocks"
    other_pct = round(max(0.0, 100.0 - total_pct), 1)

    sector_totals = {}
    for r in rows:
        sector_totals[r["sector"]] = round(sector_totals.get(r["sector"], 0.0) + r["total_pct"], 1)
    if other_pct > 0.2:
        sector_totals["Other holdings"] = round(sector_totals.get("Other holdings", 0.0) + other_pct, 1)

    items = [
        {"symbol": r["symbol"], "sector": r["sector"], "pct": r["total_pct"]}
        for r in rows[:8]
    ]
    shown_sum = sum(x["pct"] for x in items)
    if 100.0 - shown_sum > 0.5:
        items.append({"symbol": "Remaining", "sector": "Other holdings", "pct": round(100.0 - shown_sum, 1)})

    # Recompute exact sector totals from displayed items so flow ribbons sum cleanly
    sec_sum = {}
    for it in items:
        sec_sum[it["sector"]] = round(sec_sum.get(it["sector"], 0.0) + it["pct"], 1)

    return {
        "available": True,
        "sectors": sorted(
            [{"name": k, "pct": v} for k, v in sec_sum.items()],
            key=lambda x: x["pct"],
            reverse=True,
        ),
        "holdings": items,
    }


def load_fundamentals_snapshot(holdings):
    """Read optional local fundamentals.json (generated via free yfinance script)."""
    import json
    from pathlib import Path

    path = Path(__file__).parent / "data" / "fundamentals.json"
    if not path.exists():
        return {"available": False, "rows": [], "as_of": None}

    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {"available": False, "rows": [], "as_of": None}

    data = raw.get("symbols", {})
    h = pd.DataFrame(holdings) if holdings else pd.DataFrame(columns=["symbol", "asset_class", "value"])
    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum() if not h.empty else pd.Series(dtype=float)

    rows = []
    for sym, val in eq.items():
        if sym in data:
            rows.append({"symbol": sym, "value": round(float(val), 0), **data[sym]})

    return {
        "available": len(rows) > 0,
        "as_of": raw.get("as_of"),
        "source": raw.get("source", "Yahoo Finance (yfinance)"),
        "rows": rows,
    }

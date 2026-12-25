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

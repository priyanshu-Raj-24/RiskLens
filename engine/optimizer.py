import cvxpy as cp
import numpy as np
import pandas as pd
from sklearn.covariance import LedoitWolf
from health_score import health_score, look_through, ETFS, SECTORS, monthly

def solve(goal, limits):
    problem = cp.Problem(goal, limits)
    problem.solve(solver=cp.CLARABEL)
    if problem.status not in ("optimal", "optimal_inaccurate"):
        raise ValueError("Optimizer could not find a solution")
    return problem.value

def returns_of(symbols):
    r = monthly[symbols].pct_change(fill_method=None).iloc[1:]
    short = [s for s in symbols if r[s].count() < 36]
    if short:
        raise ValueError(f"Cannot optimize: under 36 months of prices for {', '.join(short)}")
    return r.dropna()

def optimize(held):
    symbols = sorted(set(held) | {"NIFTYBEES.NS"})   # JUNIORBEES only if held
    exposure = pd.DataFrame(
        {s: look_through({s: 1.0}) for s in symbols}).fillna(0)
    w = cp.Variable(len(symbols), nonneg=True)
    look = exposure.values @ w                      # company weights after ETFs
    base = [cp.sum(w) == 1]
    etf_w = cp.sum(w[[i for i, s in enumerate(symbols) if s in ETFS]])
    sectors = pd.Series(exposure.index.map(SECTORS))
    groups = [np.flatnonzero(sectors == name) for name in sectors.unique()]

    # Find each limit in order, so the stock limit gives way last
    t = cp.Variable()
    stock = max(0.15, solve(cp.Minimize(t), base + [look <= t]) + 1e-5)
    limits = base + [look <= stock]
    spread = max(1 / 12, solve(cp.Minimize(cp.sum_squares(look)), limits) + 1e-5)
    limits.append(cp.sum_squares(look) <= spread)
    s = cp.Variable()
    lowest = solve(cp.Minimize(s), limits + [cp.sum(look[g]) <= s for g in groups])
    sector = max(0.30, lowest + 1e-4)
    limits += [cp.sum(look[g]) <= sector for g in groups]
    etf_cap = 1.0
    if any(x not in ETFS for x in held):
        etf_cap = max(0.40, solve(cp.Minimize(etf_w), limits) + 1e-4)
        limits.append(etf_w <= etf_cap)

    cov = LedoitWolf().fit(returns_of(symbols)).covariance_ * 12
    solve(cp.Minimize(cp.quad_form(w, cp.psd_wrap(cov))), limits)

    relaxed = []
    if 0.401 < etf_cap < 1: relaxed.append(f"ETF limit raised to {etf_cap:.0%}")
    if sector > 0.301: relaxed.append(f"Sector limit raised to {sector:.0%}")
    if spread > 1 / 12 + 1e-4: relaxed.append(f"N lowered to {1 / spread:.1f}")
    if stock > 0.151: relaxed.append(f"Stock limit raised to {stock:.0%}")
    weights = np.clip(w.value, 0, None)
    return pd.Series(weights / weights.sum(), index=symbols), relaxed

def stats(holdings, cash):
    h = pd.DataFrame(holdings)
    total = h.value.sum() - cash
    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    moving = eq.to_dict()
    gold = h[h.asset_class == "gold"].value.sum()
    if gold:
        moving["GOLDBEES.NS"] = gold
    vol = 0.0
    if moving:
        w = np.array(list(moving.values())) / total
        cov = LedoitWolf().fit(returns_of(list(moving))).covariance_
        vol = np.sqrt(w @ cov @ w * 12) * 100
    largest = look_through(eq).max() / total * 100 if len(eq) else 0.0
    return {"volatility": round(float(vol), 1), "largest": round(float(largest), 1),
            "equity_share": round(float(eq.sum() / total * 100), 1)}

def rebalance(holdings, profile, cash):
    before = health_score(holdings, profile, cash)
    h = pd.DataFrame(holdings)
    other = {k: h[h.asset_class == k].value.sum() for k in ("cash", "debt", "gold")}
    reserve = cash
    for k in ("cash", "debt"):
        used = min(reserve, other[k])
        other[k] -= used
        reserve -= used

    old = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    total = old.sum() + sum(other.values())
    equity = total * profile["target_equity"] / 100

    new, relaxed = pd.Series(dtype=float), []
    if equity:
        weights, relaxed = optimize(list(old.index))
        new = weights * equity

    rest, pool = total - equity, sum(other.values())
    mix = ({k: rest * v / pool for k, v in other.items()} if pool
           else {"cash": 0, "debt": rest, "gold": 0})

    def build(stocks):
        rows = [{"symbol": s, "asset_class": "equity", "value": float(v)}
                for s, v in stocks.items() if v >= 1]
        return rows + [{"symbol": "", "asset_class": k, "value": float(v)}
                       for k, v in mix.items() if v >= 1]

    after = build(new)
    middle = build(old / old.sum() * equity) if len(old) else after

    trades = {s: float(new.get(s, 0) - old.get(s, 0)) for s in old.index.union(new.index)}
    trades.update({k: float(mix[k] - other[k]) for k in mix})
    return {"trades": {k: round(v) for k, v in trades.items() if abs(v) >= 1},
            "relaxed": relaxed, "before": before,
            "middle": health_score(middle, profile, 0),
            "after": health_score(after, profile, 0),
            "stats": {"before": stats(holdings, cash), "middle": stats(middle, 0),
                      "after": stats(after, 0)}}
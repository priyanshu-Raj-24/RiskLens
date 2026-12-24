import cvxpy as cp
import numpy as np
import pandas as pd
from sklearn.covariance import LedoitWolf
from health_score import health_score, SECTORS, monthly

def solve(goal, limits):
    problem = cp.Problem(goal, limits)
    problem.solve(solver=cp.CLARABEL)
    if problem.status not in ("optimal", "optimal_inaccurate"):
        raise ValueError("Optimizer could not find a solution")
    return problem.value

def optimize(symbols):
    n = len(symbols)
    cap = max(0.15, 1 / n)
    w = cp.Variable(n, nonneg=True)
    base = [cp.sum(w) == 1, w <= cap]
    groups = [[i for i, s in enumerate(symbols) if SECTORS[s] == name]
              for name in sorted({SECTORS[s] for s in symbols})]

    s = cp.Variable()
    lowest = solve(cp.Minimize(s), base + [cp.sum(w[g]) <= s for g in groups])
    sector = max(0.30, lowest + 1e-5)
    limits = base + [cp.sum(w[g]) <= sector for g in groups]

    spread = max(1 / 12, solve(cp.Minimize(cp.sum_squares(w)), limits) + 1e-5)
    limits.append(cp.sum_squares(w) <= spread)

    cov = LedoitWolf().fit(monthly[symbols].pct_change().dropna()).covariance_ * 12
    solve(cp.Minimize(cp.quad_form(w, cp.psd_wrap(cov))), limits)

    relaxed = []
    if cap > 0.1501: relaxed.append(f"Stock limit raised to {cap:.0%}")
    if sector > 0.301: relaxed.append(f"Sector limit raised to {sector:.0%}")
    if spread > 1 / 12 + 1e-4: relaxed.append(f"N lowered to {1 / spread:.1f}")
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
        returns = monthly[list(moving)].pct_change().dropna()
        w = np.array(list(moving.values())) / total
        vol = np.sqrt(w @ LedoitWolf().fit(returns).covariance_ @ w * 12) * 100
    return {"volatility": round(float(vol), 1),
            "largest": round(float(eq.max() / total * 100), 1) if len(eq) else 0.0,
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
    if equity and old.empty:
        raise ValueError("Add at least one stock to build the equity part")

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

    after_holdings = build(new)
    middle_holdings = build(old / old.sum() * equity if equity else new)

    trades = {s: float(new.get(s, 0) - old[s]) for s in old.index}
    trades.update({k: float(mix[k] - other[k]) for k in mix})
    return {"trades": {k: round(v) for k, v in trades.items() if abs(v) >= 1},
            "relaxed": relaxed, "before": before,
            "middle": health_score(middle_holdings, profile, 0),
            "after": health_score(after_holdings, profile, 0),
            "stats": {"before": stats(holdings, cash),
                      "middle": stats(middle_holdings, 0),
                      "after": stats(after_holdings, 0)}}
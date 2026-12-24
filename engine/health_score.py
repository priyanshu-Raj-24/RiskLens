from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.covariance import LedoitWolf

DATA = Path(__file__).parent / "data"
monthly = pd.read_csv(DATA / "monthly_prices.csv", index_col=0)
crash = pd.read_csv(DATA / "march_2020.csv", index_col=0).ffill()

SECTORS = {}
for sector, names in {
    "Financials": "HDFCBANK ICICIBANK SBIN AXISBANK KOTAKBANK BAJFINANCE",
    "IT": "TCS INFY HCLTECH", "Consumer": "HINDUNILVR ITC NESTLEIND TITAN ASIANPAINT",
    "Health": "SUNPHARMA CIPLA DRREDDY", "Auto": "MARUTI M&M",
    "Industry and materials": "LT ULTRACEMCO TATASTEEL",
    "Energy and utilities": "RELIANCE NTPC POWERGRID ONGC", "Telecom": "BHARTIARTL",
}.items():
    SECTORS.update({f"{n}.NS": sector for n in names.split()})

WEIGHTS = {"Risk fit": .30, "Concentration": .25, "Correlation": .15,
           "Sector": .15, "Crash fit": .15}
clip = lambda x: float(np.clip(x, 0, 100))

def health_score(holdings, profile, cash):
    if not np.isfinite(cash) or cash < 0:
        raise ValueError("Emergency cash must be zero or more")
    h = pd.DataFrame(holdings)
    safe = h[h.asset_class.isin(["cash", "debt"])].value.sum()
    if cash > safe:
        raise ValueError(f"Emergency cash is more than your cash and debt (₹{safe:,.0f})")
    total = h.value.sum() - cash
    if total <= 0:
        raise ValueError("Nothing left to score after emergency cash")

    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    etfs = [s for s in eq.index if s not in SECTORS]
    if etfs:
        raise ValueError(f"ETF look-through is not built yet: {', '.join(etfs)}")

    gap = abs(eq.sum() / total * 100 - profile["target_equity"])
    subs = {"Risk fit": clip(100 - 2.5 * gap)}

    if len(eq):
        w = (eq / eq.sum()).values
        subs["Concentration"] = clip(100 / (w ** 2).sum() / 15)
        c = None
        if len(eq) > 1:
            returns = monthly[eq.index].pct_change().dropna()
            cov = LedoitWolf().fit(returns).covariance_
            sd = np.sqrt(np.diag(cov))
            pairs = np.outer(w, w)
            np.fill_diagonal(pairs, 0)
            c = (pairs * cov / np.outer(sd, sd)).sum() / pairs.sum()
        subs["Correlation"] = 0.0 if c is None else clip(100 * (0.8 - c) / 0.6)
        largest = (eq / eq.sum()).groupby(SECTORS).sum().max()
        subs["Sector"] = clip(100 * (0.60 - largest) / 0.35)

    # March 2020 replay: debt and cash stay flat
    value = pd.Series(total, index=crash.index, dtype=float)
    moving = eq.to_dict()
    moving["GOLDBEES.NS"] = h[h.asset_class == "gold"].value.sum()
    for symbol, amount in moving.items():
        value += amount * (crash[symbol] / crash[symbol].iloc[0] - 1)
    fall = float((1 - value / value.cummax()).max() * 100)
    subs["Crash fit"] = clip(100 - 4 * max(0, fall - profile["tolerance"]))

    score = None
    if len(eq):
        score = round(sum(WEIGHTS[k] * v for k, v in subs.items()))
    risks = sorted(((WEIGHTS[k] * (100 - v), k) for k, v in subs.items() if v < 100),
                   reverse=True)[:3]
    return {"score": score, "fall": round(fall, 1),
            "subscores": {k: round(v) for k, v in subs.items()},
            "top_risks": [k for _, k in risks]}
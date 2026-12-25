from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.covariance import LedoitWolf

DATA = Path(__file__).parent / "data"
monthly = pd.read_csv(DATA / "monthly_prices.csv", index_col=0)
crash = pd.read_csv(DATA / "march_2020.csv", index_col=0).ffill()

etf_rows = pd.read_csv(DATA / "etf_holdings.csv")
ETFS = {etf: g.set_index("symbol").weight / g.weight.sum()
        for etf, g in etf_rows.groupby("etf")}

SECTORS = {}
for sector, names in {
    "Financials": "HDFCBANK ICICIBANK SBIN AXISBANK KOTAKBANK BAJFINANCE BSE SHRIRAMFIN "
                  "BAJAJFINSV SBILIFE JIOFIN HDFCLIFE",
    "IT": "TCS INFY HCLTECH TECHM",
    "Consumer": "HINDUNILVR ITC NESTLEIND TITAN ASIANPAINT ETERNAL TRENT TATACONSUM",
    "Health": "SUNPHARMA CIPLA DRREDDY APOLLOHOSP MAXHEALTH",
    "Auto": "MARUTI M&M BAJAJ-AUTO EICHERMOT TMPV",
    "Industry and materials": "LT ULTRACEMCO TATASTEEL BEL HINDALCO JSWSTEEL GRASIM "
                              "INDIGO ADANIPORTS ADANIENT",
    "Energy and utilities": "RELIANCE NTPC POWERGRID ONGC COALINDIA",
    "Telecom": "BHARTIARTL",
}.items():
    SECTORS.update({f"{n}.NS": sector for n in names.split()})
SECTORS.update({f"{n}.NS": "Financials" for n in "CHOLAFIN HDFCAMC PFC BANKBARODA BAJAJHLDNG PNB CANBK UNIONBANK MUTHOOTFIN TATACAP IRFC".split()})
SECTORS.update({f"{n}.NS": "IT" for n in "WIPRO LTM".split()})
SECTORS.update({f"{n}.NS": "Consumer" for n in "BRITANNIA VBL DMART GODREJCP".split()})
SECTORS.update({f"{n}.NS": "Health" for n in "DIVISLAB TORNTPHARM ZYDUSLIFE".split()})
SECTORS.update({f"{n}.NS": "Auto" for n in "TVSMOTOR TMCV MOTHERSON BOSCHLTD HYUNDAI".split()})
SECTORS.update({f"{n}.NS": "Industry and materials" for n in "HAL VAML CUMMINSIND CGPOWER SOLARINDS PIDILITIND VEDL POLYCAB JINDALSTEL POWERINDIA ABB SIEMENS ENRIN HINDZINC AMBUJACEM MAZDOCK".split()})
SECTORS.update({f"{n}.NS": "Energy and utilities" for n in "ADANIPOWER TATAPOWER BPCL IOC GAIL ADANIENSOL ADANIGREEN".split()})
SECTORS.update({f"{n}.NS": "Telecom" for n in "IDEA".split()})
SECTORS.update({f"{n}.NS": "Realty" for n in "DLF".split()})

WEIGHTS = {"Risk fit": .30, "Concentration": .25, "Correlation": .15,
           "Sector": .15, "Crash fit": .15}
clip = lambda x: float(np.clip(x, 0, 100))

def look_through(values):
    """Split ETF amounts into the companies they hold."""
    out = {}
    for symbol, amount in values.items():
        if symbol in ETFS:
            parts = ETFS[symbol] * amount
        elif symbol in SECTORS:
            parts = {symbol: amount}
        else:
            raise ValueError(f"No look-through data for {symbol}")
        for s, v in parts.items():
            out[s] = out.get(s, 0) + v
    return pd.Series(out, dtype=float)

def correlation(w):
    """Weighted average pairwise correlation, using stocks with 36+ months."""
    returns = monthly[list(w.index)].pct_change(fill_method=None).iloc[1:]
    usable = returns.columns[returns.count() >= 36]
    if len(usable) < 2:
        return None
    cov = LedoitWolf().fit(returns[usable].dropna()).covariance_
    sd = np.sqrt(np.diag(cov))
    pairs = np.outer(w[usable], w[usable])
    np.fill_diagonal(pairs, 0)
    return (pairs * cov / np.outer(sd, sd)).sum() / pairs.sum()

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
    gap = abs(eq.sum() / total * 100 - profile["target_equity"])
    subs = {"Risk fit": clip(100 - 2.5 * gap)}

    if len(eq):
        w = look_through(eq) / eq.sum()
        subs["Concentration"] = clip(100 / (w ** 2).sum() / 15)
        c = correlation(w)
        subs["Correlation"] = 0.0 if c is None else clip(100 * (0.8 - c) / 0.6)
        largest = w.groupby(SECTORS).sum().max()
        subs["Sector"] = clip(100 * (0.60 - largest) / 0.35)

    # March 2020 replay uses each holding's own price; debt and cash stay flat
    moving = eq[[s for s in eq.index if pd.notna(crash[s].iloc[0])]]
    if len(eq):
        if moving.sum() < 0.8 * eq.sum():
            raise ValueError("Not enough March 2020 data for these stocks (under 80%)")
        moving = moving * eq.sum() / moving.sum()
    moving = moving.to_dict()
    moving["GOLDBEES.NS"] = h[h.asset_class == "gold"].value.sum()
    value = pd.Series(total, index=crash.index, dtype=float)
    for symbol, amount in moving.items():
        value += amount * (crash[symbol] / crash[symbol].iloc[0] - 1)
    fall = float((1 - value / value.cummax()).max() * 100)
    subs["Crash fit"] = clip(100 - 4 * max(0, fall - profile["tolerance"]))

    score = round(sum(WEIGHTS[k] * v for k, v in subs.items())) if len(eq) else None
    risks = sorted(((WEIGHTS[k] * (100 - v), k) for k, v in subs.items() if v < 100),
                   reverse=True)[:3]
    return {"score": score, "fall": round(fall, 1),
            "subscores": {k: round(v) for k, v in subs.items()},
            "top_risks": [k for _, k in risks]}
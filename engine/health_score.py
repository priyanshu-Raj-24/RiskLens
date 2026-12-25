from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.covariance import LedoitWolf

from replay import crash, replay_portfolio, benchmark_replay

DATA = Path(__file__).parent / "data"
monthly = pd.read_csv(DATA / "monthly_prices.csv", index_col=0)

etf_rows = pd.read_csv(DATA / "etf_holdings.csv")
ETFS = {
    etf: g.set_index("symbol").weight / g.weight.sum()
    for etf, g in etf_rows.groupby("etf")
}
ETF_AS_OF = (
    str(etf_rows["as_of"].dropna().iloc[0])
    if "as_of" in etf_rows.columns and not etf_rows["as_of"].dropna().empty
    else "unknown"
)
DATA_AS_OF = str(monthly.index[-1])[:10]
DATA_SOURCE = "Yahoo Finance"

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

WEIGHTS = {
    "Risk fit": 0.30,
    "Concentration": 0.25,
    "Correlation": 0.15,
    "Sector": 0.15,
    "Crash fit": 0.15,
}

RISK_LABELS = {
    "Risk fit": "Equity share differs from your target",
    "Concentration": "Too much money in too few look-through stocks",
    "Correlation": "Holdings tend to move together",
    "Sector": "High exposure to a single sector",
    "Crash fit": "March 2020 fall exceeds your tolerance",
}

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
            out[s] = out.get(s, 0.0) + float(v)
    return pd.Series(out, dtype=float)


def correlation(w):
    """Weighted average pairwise correlation, using stocks with 36+ months."""
    returns = monthly[list(w.index)].pct_change(fill_method=None).iloc[1:]
    usable = returns.columns[returns.count() >= 36]
    if len(usable) < 2:
        return None
    aligned = returns[usable].dropna()
    if len(aligned) < 36:
        raise ValueError("Fewer than 36 common months of price data for correlation")
    zero_var = [s for s in usable if aligned[s].std() == 0]
    if zero_var:
        raise ValueError(f"Zero-variance price data for {', '.join(zero_var)}")

    cov = LedoitWolf().fit(aligned).covariance_
    sd = np.sqrt(np.diag(cov))
    if np.any(sd <= 0):
        raise ValueError("Zero-variance covariance detected")
    pairs = np.outer(w[usable], w[usable])
    np.fill_diagonal(pairs, 0)
    if pairs.sum() <= 0:
        return None
    return float((pairs * cov / np.outer(sd, sd)).sum() / pairs.sum())


def benchmark_stats():
    rep = benchmark_replay()
    returns = monthly["NIFTYBEES.NS"].pct_change(fill_method=None).iloc[1:].dropna()
    vol = None
    if len(returns) >= 36 and returns.std() > 0:
        vol = round(float(returns.std() * np.sqrt(12) * 100), 1)
    return {
        "symbol": "NIFTYBEES.NS",
        "label": "Nifty 50 ETF (NIFTYBEES.NS) — proxy",
        "march_2020_fall": rep["fall"] if rep else None,
        "volatility": vol,
    }


def _active_weights(subs):
    total_w = sum(WEIGHTS[k] for k in subs)
    return {k: WEIGHTS[k] / total_w for k in subs} if total_w > 0 else {}


def health_score(holdings, profile, cash, force_exclude_crash=False, allowed_crash_symbols=None):
    if not np.isfinite(cash) or cash < 0:
        raise ValueError("Emergency cash must be zero or more")
    h = pd.DataFrame(holdings)
    if h.empty:
        raise ValueError("Nothing left to score after emergency cash")

    safe = float(h[h.asset_class.isin(["cash", "debt"])].value.sum())
    if cash > safe + 1e-6:
        raise ValueError(f"Emergency cash is more than your cash and debt (₹{safe:,.0f})")
    total = float(h.value.sum()) - float(cash)
    if total <= 0:
        raise ValueError("Nothing left to score after emergency cash")

    eq = h[h.asset_class == "equity"].groupby("symbol").value.sum()
    has_equity = bool(len(eq) > 0 and eq.sum() > 0)
    eq_share = float(eq.sum() / total * 100) if has_equity else 0.0
    gap = abs(eq_share - profile["target_equity"])
    subs = {"Risk fit": clip(100 - 2.5 * gap)}

    metrics = {
        "equity_share": round(eq_share, 1),
        "effective_n": None,
        "avg_correlation": None,
        "largest_sector": None,
        "largest_sector_share": None,
        "largest_position": None,
        "largest_position_share": None,
        "sector_breakdown": {},
    }

    if has_equity:
        w = look_through(eq) / eq.sum()
        eff_n = float(1.0 / (w ** 2).sum())
        subs["Concentration"] = clip(100 * eff_n / 15)

        c = correlation(w)
        subs["Correlation"] = 0.0 if c is None else clip(100 * (0.8 - c) / 0.6)

        sector_series = w.groupby(SECTORS).sum().sort_values(ascending=False)
        largest_s = float(sector_series.max())
        subs["Sector"] = clip(100 * (0.60 - largest_s) / 0.35)

        metrics.update({
            "effective_n": round(eff_n, 1),
            "avg_correlation": round(c, 2) if c is not None else None,
            "largest_sector": str(sector_series.index[0]),
            "largest_sector_share": round(largest_s * 100, 1),
            "largest_position": str(w.idxmax()),
            "largest_position_share": round(float(w.max()) * 100, 1),
            "sector_breakdown": {
                str(k): round(float(v) * 100, 1) for k, v in sector_series.items()
            },
        })

    # March 2020 replay
    rep = replay_portfolio(holdings, allowed_symbols=allowed_crash_symbols)
    exclude_crash = force_exclude_crash or rep["not_enough_data"]

    if not exclude_crash and rep["fall_raw"] is not None:
        subs["Crash fit"] = clip(100 - 4 * max(0.0, rep["fall_raw"] - profile["tolerance"]))

    # Redistribute weights proportionally across applicable parts when crash fit is excluded
    weights_used = _active_weights(subs) if exclude_crash else {k: WEIGHTS[k] for k in subs}

    score = None
    if has_equity:
        score = round(sum(weights_used[k] * subs[k] for k in subs))

    risk_items = []
    for k, v in subs.items():
        impact = weights_used[k] * (100 - v)
        if impact > 1e-6:
            risk_items.append({
                "name": k,
                "score": round(v),
                "weight_pct": round(weights_used[k] * 100, 1),
                "impact": round(impact, 1),
                "description": RISK_LABELS[k],
            })
    risk_items.sort(key=lambda x: x["impact"], reverse=True)
    top_risk_details = risk_items[:3]

    return {
        "score": score,
        "has_equity": has_equity,
        "fall": rep["fall"],
        "fall_raw": rep["fall_raw"],
        "crash_coverage": rep["coverage"],
        "missing_2020": rep["missing_2020"],
        "not_enough_data": rep["not_enough_data"],
        "crash_fit_excluded": exclude_crash,
        "drawdown": rep["drawdown"],
        "dates": rep["dates"],
        "subscores": {k: round(v) for k, v in subs.items()},
        "weights_used": {k: round(v * 100, 1) for k, v in weights_used.items()},
        "top_risks": [r["name"] for r in top_risk_details],
        "top_risk_details": top_risk_details,
        "metrics": metrics,
        "etf_as_of": ETF_AS_OF,
        "data_as_of": DATA_AS_OF,
        "data_source": DATA_SOURCE,
    }

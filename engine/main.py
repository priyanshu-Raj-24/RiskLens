import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from pydantic import BaseModel

from analytics import (
    overlap_and_lookthrough,
    efficient_frontier,
    walk_forward_backtest,
    proof_suite,
    risk_metrics_suite,
    correlation_matrix_data,
    portfolio_history_backcast,
    diversification_flow,
    load_fundamentals_snapshot,
)
from emergency_cash import set_aside
from analyst_consensus import get_analyst_consensus
from explain import explain
from health_score import health_score, monthly, DATA_AS_OF, ETF_AS_OF, DATA_SOURCE, SECTORS, ETFS
from market_store import ensure_holdings_loaded, ensure_symbol_loaded, search_symbols
from optimizer import rebalance
from portfolio import latest as portfolio_latest, parse_portfolio
from replay import crash
from risk_profile import risk_profile

load_dotenv()
app = FastAPI()

_client = None
SAMPLE_PATH = Path(__file__).resolve().parent.parent / "samples" / "sample_portfolio.csv"


def get_genai_client():
    """Initialize Gemini client lazily so offline mode works without an API key."""
    global _client
    if _client is not None:
        return _client
    if not (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")):
        return None
    try:
        from google import genai
        _client = genai.Client()
        return _client
    except Exception as e:
        print("Gemini client unavailable (using template):", e)
        return None


class Answers(BaseModel):
    answers: list[int]


class Upload(BaseModel):
    csv: str


class HealthInput(BaseModel):
    holdings: list[dict]
    profile: dict
    cash: float


class SymbolInput(BaseModel):
    symbol: str


def run(data, fn):
    try:
        ensure_holdings_loaded(data.holdings, monthly, crash, SECTORS, portfolio_latest)
        kept, note = set_aside(data.holdings, data.cash)
        result = fn(kept, data.profile, 0)
    except ValueError as e:
        return {"error": str(e)}

    notes = [note] if note else []
    target_res = result.get("before", result)
    missing = target_res.get("missing_2020", [])
    cov = target_res.get("crash_coverage")
    if missing:
        if target_res.get("not_enough_data"):
            notes.append(
                f"No March 2020 data for {', '.join(missing)} "
                f"({cov}% covered — under 80%, crash fit excluded)."
            )
        else:
            notes.append(
                f"No March 2020 data for {', '.join(missing)} "
                f"({cov}% covered); covered holdings are reweighted."
            )

    result.update(
        note=" ".join(notes).strip(),
        as_of=DATA_AS_OF,
        etf_as_of=ETF_AS_OF,
        data_source=DATA_SOURCE,
    )
    return result


@app.get("/test")
def test():
    client = get_genai_client()
    if client is None:
        return {"engine": "connected", "gemini": "offline (template mode)"}
    try:
        reply = client.models.generate_content(
            model="gemini-3.5-flash-lite", contents="Reply with OK"
        )
        return {"engine": "connected", "gemini": reply.text}
    except Exception as e:
        return {"engine": "connected", "gemini": f"offline ({e})"}


@app.get("/sample")
def sample():
    if not SAMPLE_PATH.exists():
        return {"error": "Sample portfolio CSV not found"}
    csv_text = SAMPLE_PATH.read_text(encoding="utf-8-sig")
    parsed = parse_portfolio(csv_text)
    parsed["csv"] = csv_text
    return parsed


@app.post("/profile")
def profile(data: Answers):
    try:
        return risk_profile(data.answers)
    except ValueError as e:
        return {"error": str(e)}


@app.post("/upload")
def upload(data: Upload):
    return parse_portfolio(data.csv)


@app.get("/universe")
def universe():
    """Return available NSE stocks and ETFs with latest saved price & sector."""
    latest = monthly.ffill().iloc[-1]
    items = []
    for sym in sorted(latest.index):
        if sym == "GOLDBEES.NS":
            items.append({"symbol": sym, "asset_class": "gold", "sector": "Gold ETF", "price": round(float(latest[sym]), 2)})
        elif sym in ETFS:
            items.append({"symbol": sym, "asset_class": "equity", "sector": "Index ETF", "price": round(float(latest[sym]), 2)})
        elif sym in SECTORS:
            items.append({"symbol": sym, "asset_class": "equity", "sector": SECTORS[sym], "price": round(float(latest[sym]), 2)})
    return {"symbols": items, "as_of": DATA_AS_OF}


@app.get("/search")
def search(q: str = "", limit: int = 20):
    """Search across saved ~103 stocks/ETFs + full 2,669 NSE equity master list."""
    safe_limit = max(1, min(50, int(limit)))
    return {"symbols": search_symbols(q, monthly, SECTORS, ETFS, safe_limit)}


@app.post("/stock/ensure")
def stock_ensure(data: SymbolInput):
    """Ensure a valid NSE stock is loaded into runtime memory (cached on disk)."""
    try:
        return ensure_symbol_loaded(data.symbol, monthly, crash, SECTORS, portfolio_latest)
    except ValueError as e:
        return {"error": str(e)}
    except Exception as e:
        return {"error": f"Could not load '{data.symbol}': {e}"}


@app.post("/insights")
def insights(data: HealthInput):
    """Fast portfolio analytics suite (risk metrics, correlation matrix, history, flow, ratios)."""
    try:
        ensure_holdings_loaded(data.holdings, monthly, crash, SECTORS, portfolio_latest)
        kept, _ = set_aside(data.holdings, data.cash)
    except ValueError as e:
        return {"error": str(e)}
    return {
        "risk_metrics": risk_metrics_suite(kept),
        "correlation": correlation_matrix_data(kept),
        "history": portfolio_history_backcast(kept),
        "flow": diversification_flow(kept),
        "fundamentals": load_fundamentals_snapshot(kept),
        "as_of": DATA_AS_OF,
        "etf_as_of": ETF_AS_OF,
        "data_source": DATA_SOURCE,
    }


@app.post("/health")
def health(data: HealthInput):
    res = run(data, health_score)
    if "error" not in res:
        kept, _ = set_aside(data.holdings, data.cash)
        res["analysis"] = overlap_and_lookthrough(kept)
    return res


@app.post("/analytics")
def analytics(data: HealthInput):
    """Stretch investor insights: overlap, efficient frontier, and walk-forward backtest."""
    try:
        ensure_holdings_loaded(data.holdings, monthly, crash, SECTORS, portfolio_latest)
        kept, _ = set_aside(data.holdings, data.cash)
        reb = rebalance(kept, data.profile, 0)
    except ValueError as e:
        return {"error": str(e)}

    before_eq = {}
    for h in kept:
        if h["asset_class"] == "equity":
            before_eq[h["symbol"]] = before_eq.get(h["symbol"], 0.0) + float(h["value"])
    held_symbols = sorted(before_eq.keys())

    return {
        "overlap": overlap_and_lookthrough(kept),
        "frontier": efficient_frontier(held_symbols, reb["after_equity_weights"], before_eq),
        "backtest": walk_forward_backtest(kept, data.profile),
        "proof_suite": proof_suite(kept, data.profile, reb["after_equity_weights"], 0),
        "as_of": DATA_AS_OF,
        "etf_as_of": ETF_AS_OF,
        "data_source": DATA_SOURCE,
    }


@app.post("/fix")
def fix(data: HealthInput):
    return run(data, rebalance)


@app.post("/explain")
def explain_route(data: HealthInput):
    result = run(data, rebalance)
    return result if "error" in result else explain(get_genai_client(), result, data.profile)


@app.post("/consensus")
def consensus_route(data: HealthInput):
    """Return third-party analyst consensus for individual equity stocks (reference only)."""
    return get_analyst_consensus(data.holdings)

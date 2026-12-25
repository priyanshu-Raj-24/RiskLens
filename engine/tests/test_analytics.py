import json
from pathlib import Path

from analytics import (
    overlap_and_lookthrough,
    efficient_frontier,
    walk_forward_backtest,
    risk_metrics_suite,
    correlation_matrix_data,
    portfolio_history_backcast,
    diversification_flow,
    load_fundamentals_snapshot,
)
from optimizer import rebalance
from portfolio import parse_portfolio
from risk_profile import risk_profile


def _sample_holdings():
    path = Path(__file__).parents[2] / "samples" / "sample_portfolio.csv"
    data = parse_portfolio(path.read_text(encoding="utf-8-sig"))
    assert not data["errors"]
    return data["holdings"]


def test_direct_etf_overlap_detected():
    rows = [
        {"symbol": "HDFCBANK.NS", "asset_class": "equity", "value": 500000},
        {"symbol": "NIFTYBEES.NS", "asset_class": "equity", "value": 500000},
    ]
    res = overlap_and_lookthrough(rows)
    assert res["has_equity"] is True
    assert any(o["symbol"] == "HDFCBANK.NS" for o in res["direct_etf_overlaps"])
    top = res["top_lookthrough"][0]
    assert top["symbol"] == "HDFCBANK.NS"
    assert top["direct_pct"] == 50.0
    assert top["etf_pct"] > 0
    assert top["exceeds_cap"] is True
    assert res["etf_pair_overlaps"][0]["common_stocks"] == 0
    json.dumps(res)


def test_overlap_no_equity():
    rows = [{"symbol": "", "asset_class": "debt", "value": 100000}]
    res = overlap_and_lookthrough(rows)
    assert res["has_equity"] is False
    assert res["top_lookthrough"] == []
    assert res["direct_etf_overlaps"] == []
    assert res["asset_mix"]["debt"]["pct"] == 100.0
    json.dumps(res)


def test_efficient_frontier_and_walk_forward_backtest():
    holdings = _sample_holdings()
    profile = risk_profile([2] * 13)
    reb = rebalance(holdings, profile, 0)
    before_eq = {h["symbol"]: h["value"] for h in holdings if h["asset_class"] == "equity"}
    held = sorted(before_eq.keys())

    fr = efficient_frontier(held, reb["after_equity_weights"], before_eq)
    assert fr["available"] is True
    assert len(fr["curve"]) >= 5
    assert len(fr["markers"]) == 3
    json.dumps(fr)

    bt = walk_forward_backtest(holdings, profile)
    assert bt["available"] is True
    assert len(bt["dates"]) == len(bt["before_index"]) == len(bt["after_index"]) == len(bt["benchmark_index"])
    assert bt["metrics"]["after"]["realized_vol"] < bt["metrics"]["before"]["realized_vol"]
    json.dumps(bt)


def test_risk_metrics_correlation_history_flow_and_fundamentals():
    holdings = _sample_holdings()

    rm = risk_metrics_suite(holdings)
    assert rm["available"] is True
    assert rm["portfolio"]["volatility"] > 0
    assert rm["portfolio"]["max_drawdown"] > 0
    assert rm["benchmark"]["beta"] == 1.0
    assert len(rm["per_holding"]) >= 5
    json.dumps(rm)

    corr = correlation_matrix_data(holdings)
    assert corr["available"] is True
    n = len(corr["symbols"])
    assert len(corr["matrix"]) == n
    assert corr["matrix"][0][0] == 1.0
    assert len(corr["moves_together"]) >= 1
    assert len(corr["moves_least"]) >= 1
    json.dumps(corr)

    hist = portfolio_history_backcast(holdings)
    assert hist["available"] is True
    assert len(hist["dates"]) == len(hist["portfolio"]) == len(hist["benchmark"])
    assert hist["portfolio"][-1] == round(sum(h["value"] for h in holdings), 0)
    json.dumps(hist)

    flow = diversification_flow(holdings)
    assert flow["available"] is True
    assert len(flow["sectors"]) >= 1
    assert len(flow["holdings"]) >= 1
    json.dumps(flow)

    fund = load_fundamentals_snapshot(holdings)
    assert isinstance(fund["available"], bool)
    json.dumps(fund)

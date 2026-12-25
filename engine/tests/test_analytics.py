import json
from pathlib import Path

from analytics import overlap_and_lookthrough, efficient_frontier, walk_forward_backtest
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

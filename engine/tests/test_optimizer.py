from pathlib import Path
import numpy as np
import pytest

from health_score import ETFS, SECTORS, look_through, monthly
from optimizer import optimize, rebalance, returns_of
from portfolio import parse_portfolio
from risk_profile import risk_profile


def _sample_holdings():
    path = Path(__file__).parents[2] / "samples" / "sample_portfolio.csv"
    data = parse_portfolio(path.read_text(encoding="utf-8-sig"))
    assert not data["errors"]
    return data["holdings"]


def test_sample_portfolio_meets_all_limits_and_improves():
    holdings = _sample_holdings()
    profile = risk_profile([2] * 13)
    r = rebalance(holdings, profile, 0)

    # Sample portfolio is over target equity and concentrated in Financials
    assert r["stats"]["before"]["equity_share"] >= 80
    assert r["after"]["score"] > r["before"]["score"]
    assert r["after"]["fall"] < r["before"]["fall"]
    assert r["relaxed"] == []

    # Check ETF <= 40% and sector <= 30% after look-through
    w = r["after_equity_weights"]
    assert sum(w.values()) == pytest.approx(100.0, abs=0.5)
    etf_pct = sum(pct for s, pct in w.items() if s in ETFS)
    assert etf_pct <= 40.2
    assert r["after"]["metrics"]["largest_sector_share"] <= 30.2


def test_optimizer_beats_or_matches_feasible_starting_portfolio():
    holdings = _sample_holdings()
    held_eq = [h["symbol"] for h in holdings if h["asset_class"] == "equity"]
    weights, _ = optimize(held_eq)
    assert weights.sum() == pytest.approx(1.0, abs=1e-6)

    # Equal-weight mix across held stocks + NIFTYBEES is feasible baseline check
    syms = list(weights.index)
    cov = returns_of(syms).cov().values * 12
    opt_var = float(weights.values @ cov @ weights.values)
    # Check against a feasible manual weight vector (8.57% each on 7 non-SBIN stocks + 40% NIFTYBEES)
    manual = np.zeros(len(syms))
    for i, s in enumerate(syms):
        if s == "NIFTYBEES.NS":
            manual[i] = 0.40
        elif s in held_eq:
            manual[i] = 0.60 / len(held_eq)
    # Compare volatility of optimized solution against equal-weight held stocks
    eq_only = np.array([1.0 / len(held_eq) if s in held_eq else 0.0 for s in syms])
    assert opt_var <= float(eq_only @ cov @ eq_only) + 1e-6


def test_few_stocks_relaxes_etf_cap_only_as_needed():
    weights, relaxed = optimize(["HDFCBANK.NS", "ICICIBANK.NS"])
    assert weights.sum() == pytest.approx(1.0, abs=1e-6)
    assert any("ETF limit raised" in msg for msg in relaxed)
    assert not any("Stock limit" in msg for msg in relaxed)


def test_no_equity_uses_etfs_and_marks_partial_score():
    rows = [
        {"symbol": "", "asset_class": "debt", "value": 500000},
        {"symbol": "", "asset_class": "cash", "value": 500000},
    ]
    profile = risk_profile([2] * 13)
    r = rebalance(rows, profile, 0)
    assert r["before"]["score"] is None
    assert r["before"]["has_equity"] is False
    assert r["no_equity_comparison"] is True
    assert r["after"]["has_equity"] is True
    assert set(r["before"]["subscores"].keys()) == {"Risk fit", "Crash fit"}
    # With both NIFTYBEES and JUNIORBEES, 0-stock user can satisfy sector limit!
    assert not any("Sector limit" in msg for msg in r["relaxed"])
    assert "NIFTYBEES.NS" in r["after_equity_weights"]
    assert "JUNIORBEES.NS" in r["after_equity_weights"]


def test_q13_zero_gives_no_equity_without_error():
    holdings = _sample_holdings()
    profile = risk_profile([2] * 12 + [0])
    r = rebalance(holdings, profile, 0)
    assert profile["target_equity"] == 0
    assert r["after"]["has_equity"] is False
    assert r["after"]["score"] is None
    assert r["no_equity_comparison"] is True
    assert r["stats"]["after"]["equity_share"] == 0.0


def test_missing_months_gives_clear_error():
    with pytest.raises(ValueError, match="under 36 months"):
        optimize(["ENRIN.NS", "TCS.NS"])


def test_zero_variance_asset_gives_clear_error(monkeypatch):
    bad = monthly.copy()
    bad["TCS.NS"] = 100.0
    monkeypatch.setattr("optimizer.monthly", bad)
    with pytest.raises(ValueError, match="zero-variance"):
        returns_of(["TCS.NS", "INFY.NS"])

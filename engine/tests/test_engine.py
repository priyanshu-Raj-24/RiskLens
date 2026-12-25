import time
from pathlib import Path
import pytest

from emergency_cash import set_aside
from explain import is_safe
from health_score import health_score
from optimizer import rebalance
from portfolio import parse_portfolio
from replay import march_2020_text
from risk_profile import risk_profile


def test_demo_flow_under_60_seconds():
    t0 = time.perf_counter()
    path = Path(__file__).parents[2] / "samples" / "sample_portfolio.csv"
    data = parse_portfolio(path.read_text(encoding="utf-8-sig"))
    profile = risk_profile([2] * 13)
    assert profile["target_equity"] == 50 and not data["errors"]
    r = rebalance(data["holdings"], profile, 0)
    elapsed = time.perf_counter() - t0
    assert r["after"]["fall"] < r["before"]["fall"]
    assert r["after"]["score"] > r["before"]["score"]
    assert elapsed < 60.0


def test_emergency_cash_all_cases():
    rows = [
        {"symbol": "", "asset_class": "cash", "value": 100},
        {"symbol": "", "asset_class": "debt", "value": 150},
        {"symbol": "GOLDBEES.NS", "asset_class": "gold", "value": 250},
        {"symbol": "TCS.NS", "asset_class": "equity", "value": 500},
    ]
    # Negative / non-number rejected
    with pytest.raises(ValueError):
        set_aside(rows, -1)
    with pytest.raises(ValueError):
        set_aside(rows, "abc")

    # E below cash
    kept, note = set_aside(rows, 50)
    assert sum(h["value"] for h in kept) == pytest.approx(950)
    assert note == ""

    # E between cash and cash + debt
    kept, note = set_aside(rows, 200)
    assert sum(h["value"] for h in kept) == pytest.approx(800)
    assert note == ""

    # E above cash + debt (touches gold and equity)
    kept, note = set_aside(rows, 600)
    assert sum(h["value"] for h in kept) == pytest.approx(400)
    assert "short of your emergency amount" in note
    assert "₹250 of gold" in note
    assert "₹100 of equity" in note

    # E equal to V (gap ₹0)
    with pytest.raises(ValueError, match="₹0 short"):
        set_aside(rows, 1000)

    # E above V
    with pytest.raises(ValueError, match="₹200 short"):
        set_aside(rows, 1200)


def test_under_target_worse_crash_text():
    text = march_2020_text(
        before_raw=10.2,
        after_raw=22.4,
        before_round=10.2,
        after_round=22.4,
        equity_share=20.0,
        target_equity=50,
        tolerance=20,
    )
    assert "adds stocks to reach your 50% target" in text
    assert "22.4% against 10.2%" in text
    assert "This is more than the 20% you said you accept." in text


def test_march_2020_rounded_tie_uses_neutral_text():
    text = march_2020_text(
        before_raw=18.31,
        after_raw=18.29,
        before_round=18.3,
        after_round=18.3,
        equity_share=80.0,
        target_equity=50,
        tolerance=20,
    )
    assert text == "March 2020 fall: 18.3% before, 18.3% after."


def test_under_80_percent_2020_coverage_spreads_crash_weight():
    # 50% HYUNDAI.NS (no 2020 data), 50% TCS.NS -> 50% coverage (<80%)
    rows = [
        {"symbol": "HYUNDAI.NS", "asset_class": "equity", "value": 500000},
        {"symbol": "TCS.NS", "asset_class": "equity", "value": 500000},
    ]
    res = health_score(rows, risk_profile([2] * 13), 0)
    assert res["not_enough_data"] is True
    assert res["fall"] is None
    assert "Crash fit" not in res["subscores"]
    assert res["crash_fit_excluded"] is True
    assert sum(res["weights_used"].values()) == pytest.approx(100.0, abs=0.2)
    assert "HYUNDAI.NS" in res["missing_2020"]


def test_csv_unknown_symbols_and_bad_rows():
    bad_csv = (
        "symbol,asset_class,quantity,value\n"
        "FAKE.NS,equity,,10000\n"
        "TCS.NS,crypto,,10000\n"
        "TCS.NS,equity,,-500\n"
        "INFY.NS,equity, , \n"
    )
    parsed = parse_portfolio(bad_csv)
    assert parsed["holdings"] == []
    assert len(parsed["errors"]) == 4


def test_number_check():
    facts = {"fall": "19.4%"}
    assert is_safe("It would have fallen 19.4%.", facts)
    assert not is_safe("It would have fallen 19.5%.", facts)
    assert not is_safe("It would have fallen by half.", facts)

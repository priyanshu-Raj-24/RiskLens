from pathlib import Path
import pytest
from emergency_cash import set_aside
from explain import is_safe
from optimizer import rebalance
from portfolio import parse_portfolio
from risk_profile import risk_profile

def test_demo_flow():
    path = Path(__file__).parents[2] / "samples" / "sample_portfolio.csv"
    data = parse_portfolio(path.read_text(encoding="utf-8-sig"))
    profile = risk_profile([2] * 13)
    assert profile["target_equity"] == 50 and not data["errors"]
    r = rebalance(data["holdings"], profile, 0)
    assert r["after"]["fall"] < r["before"]["fall"]
    assert r["after"]["score"] > r["before"]["score"]

def test_emergency_cash():
    rows = [{"symbol": "", "asset_class": "cash", "value": 100},
            {"symbol": "TCS.NS", "asset_class": "equity", "value": 900}]
    kept, note = set_aside(rows, 200)
    assert kept[0]["value"] == pytest.approx(800) and note
    with pytest.raises(ValueError):
        set_aside(rows, 1000)

def test_number_check():
    facts = {"fall": "19.4%"}
    assert is_safe("It would have fallen 19.4%.", facts)
    assert not is_safe("It would have fallen 19.5%.", facts)
    assert not is_safe("It would have fallen by half.", facts)
    
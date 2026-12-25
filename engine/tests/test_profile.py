import pytest
from risk_profile import risk_profile


def test_moderate_demo_profile():
    p = risk_profile([2] * 13)
    assert p["profile"] == "Moderate"
    assert p["capacity"] == 50.0
    assert p["willingness"] == 50.0
    assert p["score"] == 50.0
    assert p["profile_equity"] == 50
    assert p["target_equity"] == 50
    assert p["tolerance"] == 20
    assert not p["cap_applied"]


def test_uses_lower_of_capacity_and_willingness():
    # High capacity (all 4s), moderate willingness (all 2s)
    p = risk_profile([4] * 7 + [2] * 6)
    assert p["capacity"] == 100.0
    assert p["willingness"] == 50.0
    assert p["score"] == 50.0
    assert p["profile"] == "Moderate"


def test_emergency_fund_and_horizon_force_conservative():
    p_ef = risk_profile([4, 4, 0, 4, 4, 4, 4] + [4] * 6)
    assert p_ef["profile"] == "Conservative"
    assert p_ef["target_equity"] == 30
    assert any("emergency fund" in r for r in p_ef["forced_reasons"])

    p_hz = risk_profile([4, 0, 4, 4, 4, 4, 4] + [4] * 6)
    assert p_hz["profile"] == "Conservative"
    assert any("horizon" in r for r in p_hz["forced_reasons"])


def test_q10_under_5_caps_equity_and_tolerance():
    p = risk_profile([4] * 9 + [0] + [4] * 3)
    assert p["profile"] == "Conservative"
    assert p["target_equity"] <= 10
    assert p["tolerance"] == 5
    assert p["cap_applied"] is True
    assert "under 5%" in p["cap_message"]
    assert "design choice" in p["cap_message"]


def test_q13_zero_gives_no_equity_and_cap_message():
    p = risk_profile([3] * 12 + [0])
    assert p["target_equity"] == 0
    assert p["cap_applied"] is True
    assert "0%" in p["cap_message"]
    assert "Your profile is" in p["cap_message"]


def test_invalid_answers_rejected():
    with pytest.raises(ValueError):
        risk_profile([2] * 12)
    with pytest.raises(ValueError):
        risk_profile([5] * 13)
    with pytest.raises(ValueError):
        risk_profile([True] * 13)

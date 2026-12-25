from explain import explain
from number_check import check_explanation, is_safe


class _FakeModels:
    def __init__(self, text):
        self._text = text

    def generate_content(self, model, contents):
        return type("Resp", (), {"text": self._text})()


class _FakeClient:
    def __init__(self, text):
        self.models = _FakeModels(text)


def test_exact_match_passes():
    facts = {"Fall with the current mix": "19.4%", "Period tested": "March 2020"}
    assert is_safe("In March 2020 the portfolio would have fallen 19.4%.", facts)


def test_invented_number_triggers_rejection():
    facts = {"Fall with the current mix": "19.4%"}
    ok, reason = check_explanation("It would have fallen 19.4% instead of 25%.", facts)
    assert not ok
    assert "25" in reason


def test_changed_decimal_triggers_rejection():
    facts = {"Fall with the current mix": "19.4%"}
    assert not is_safe("It would have fallen 19.5%.", facts)


def test_sign_flip_triggers_rejection():
    facts = {"Fall with the current mix": "19.4%"}
    assert not is_safe("It would have fallen -19.4%.", facts)


def test_number_words_and_multipliers_trigger_rejection():
    facts = {"Fall with the current mix": "19.4%"}
    for bad in ("half", "double", "three", "lakh", "crore", "twenty", "halved"):
        assert not is_safe(f"The fall was {bad} of 19.4%.", facts), f"Should reject '{bad}'"


def test_explain_falls_back_to_template_when_ai_invents_number():
    result = {
        "before": {"fall": 37.8, "fall_raw": 37.8, "score": 27, "top_risks": ["Risk fit"]},
        "after": {"fall": 18.3, "fall_raw": 18.3, "score": 92, "top_risks": []},
        "stats": {
            "before": {"equity_share": 89.1, "volatility": 13.2, "largest": 21.7},
            "after": {"equity_share": 50.0, "volatility": 6.6, "largest": 7.1},
        },
        "no_equity_comparison": False,
    }
    profile = {"profile": "Moderate", "target_equity": 50, "tolerance": 20}
    out = explain(_FakeClient("The fall was cut in half to 18.3%."), result, profile)
    assert out["source"] == "Template"
    assert "37.8%" in out["text"]
    assert "18.3%" in out["text"]


def test_explain_offline_none_client_handles_not_enough_data():
    result = {
        "before": {"fall": None, "fall_raw": None, "score": 60, "top_risks": ["Risk fit"]},
        "after": {"fall": None, "fall_raw": None, "score": 85, "top_risks": []},
        "stats": {
            "before": {"equity_share": 70.0, "volatility": None, "largest": 20.0},
            "after": {"equity_share": 50.0, "volatility": 6.5, "largest": 7.0},
        },
        "no_equity_comparison": False,
    }
    profile = {"profile": "Moderate", "target_equity": 50, "tolerance": 20}
    out = explain(None, result, profile)
    assert out["source"] == "Template"
    assert "not enough" in out["text"].lower()

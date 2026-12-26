import json
from number_check import check_explanation, is_safe  # noqa: F401 (re-exported for callers)

RISK_NAMES = {
    "Risk fit": "stock share does not match your risk profile",
    "Concentration": "too much money in too few stocks",
    "Correlation": "stocks tend to move together",
    "Sector": "too much money in the same industry",
    "Crash fit": "a crash fall larger than you accept",
}


def _fmt_pct(val):
    return "not enough data" if val is None else f"{val:g}%"


def _build_facts(result, profile):
    before, after = result["before"], result["after"]
    st_b, st_a = result["stats"]["before"], result["stats"]["after"]
    facts = {
        "Period tested": "March 2020",
        "Number of top risks reported": str(len(before["top_risks"])),
        "Profile": profile["profile"],
        "Target share in stocks": f"{profile['target_equity']}%",
        "Current share in stocks": f"{st_b['equity_share']:g}%",
        "Largest fall you accept": f"{profile['tolerance']}%",
        "Fall with the current mix": _fmt_pct(before["fall"]),
        "Fall with the new mix": _fmt_pct(after["fall"]),
        "Main risks in the current mix": [RISK_NAMES[r] for r in before["top_risks"]],
    }
    if not result.get("no_equity_comparison") and before["score"] is not None and after["score"] is not None:
        facts["Score before"] = f"{before['score']}"
        facts["Score after"] = f"{after['score']}"
    if st_b.get("volatility") is not None:
        facts["Volatility before"] = f"{st_b['volatility']:g}%"
    if st_a.get("volatility") is not None:
        facts["Volatility after"] = f"{st_a['volatility']:g}%"
    if st_b.get("largest") is not None:
        facts["Largest position before"] = f"{st_b['largest']:g}%"
    if st_a.get("largest") is not None:
        facts["Largest position after"] = f"{st_a['largest']:g}%"
    return facts


def _template_text(facts, result, profile):
    before, after = result["before"], result["after"]
    if before["fall"] is None or after["fall"] is None:
        text = (
            "There is not enough March 2020 price data (under 80% coverage) to compare "
            "the crash replay for your current and new mixes. "
            f"Your target stock share is {facts['Target share in stocks']}."
        )
        return text

    text = (
        f"In March 2020 your current mix would have fallen {facts['Fall with the current mix']}. "
        f"The new mix would have fallen {facts['Fall with the new mix']}. "
        f"You said you accept {facts['Largest fall you accept']}."
    )
    if after["fall_raw"] is not None and after["fall_raw"] > profile["tolerance"]:
        text += (
            f" Even this mix would have fallen {facts['Fall with the new mix']} in March 2020, "
            f"more than the {facts['Largest fall you accept']} you said you accept."
        )
    return text


def explain(client, result, profile):
    facts = _build_facts(result, profile)
    if client is None:
        return {"source": "Template", "text": _template_text(facts, result, profile)}

    prompt = (
        "Explain these portfolio analysis figures to a beginner in under 80 words, "
        "using short, everyday sentences. The fact labels are only for you: "
        "write natural English. Copy numbers exactly as written (including signs and units). "
        "Do not add or calculate numbers, write numbers as words, use multipliers like half or double, "
        "name stocks to buy or sell, or give any investment advice or recommendation. "
        "This is strictly an analysis summary so the portfolio manager can decide. "
        "This is a replay, so say 'would have fallen', never 'fell'. "
        "Facts: " + json.dumps(facts)
    )
    try:
        text = client.models.generate_content(
            model="gemini-3.5-flash-lite", contents=prompt
        ).text
        ok, reason = check_explanation(text, facts)
        if ok:
            return {"text": text.strip(), "source": "AI, numbers checked"}
        print(f"Rejected AI text ({reason}):", text)
    except Exception as e:
        print("AI failed:", e)

    return {"source": "Template", "text": _template_text(facts, result, profile)}

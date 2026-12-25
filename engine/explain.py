import json, re

WORDS = r"\b(one|two|three|four|five|six|seven|eight|nine|ten|half|double|triple|twice|quarter|third|hundred|thousand|lakh|crore|million)\b"

RISK_NAMES = {
    "Risk fit": "stock share does not match your risk profile",
    "Concentration": "too much money in too few stocks",
    "Correlation": "stocks tend to move together",
    "Sector": "too much money in the same industry",
    "Crash fit": "a crash fall larger than you accept",
}

def numbers(text):
    return {n.replace(",", "") for n in re.findall(r"\d+(?:,\d+)*(?:\.\d+)?", text)}

def is_safe(text, facts):
    allowed = numbers(json.dumps(facts))
    return numbers(text) <= allowed and not re.search(WORDS, text, re.I)

def explain(client, result, profile):
    before, after = result["before"], result["after"]
    facts = {
        "Period tested": "March 2020",
        "Fall with the current mix": f"{before['fall']:g}%",
        "Fall with the new mix": f"{after['fall']:g}%",
        "Largest fall you accept": f"{profile['tolerance']}%",
        "Target share in stocks": f"{profile['target_equity']}%",
        "Main risks in the current mix": [RISK_NAMES[r] for r in before["top_risks"]],
    }
    prompt = ("Explain these portfolio results to a beginner in under 80 words, "
              "using short, everyday sentences. The fact labels are only for you: "
              "write natural English. Copy numbers exactly. Do not add or calculate "
              "numbers, write numbers as words, or name stocks to buy or sell. "
              "This is a replay, so say 'would have fallen', never 'fell'. "
              "Facts: " + json.dumps(facts))
    try:
        text = client.models.generate_content(
            model="gemini-3.5-flash-lite", contents=prompt).text
        if text and "_" not in text and is_safe(text, facts):
            return {"text": text, "source": "AI, numbers checked"}
        print("Rejected AI text:", text)
    except Exception as e:
        print("AI failed:", e)

    return {"source": "Template", "text":
            f"In March 2020 your current mix would have fallen {facts['Fall with the current mix']}. "
            f"The new mix would have fallen {facts['Fall with the new mix']}. "
            f"You said you accept {facts['Largest fall you accept']}."}
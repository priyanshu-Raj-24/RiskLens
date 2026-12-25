import json
import re

NUMBER_WORDS = (
    r"\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|"
    r"thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|"
    r"thirty|forty|fifty|sixty|seventy|eighty|ninety|dozen|"
    r"half|halves|halved|double|doubled|triple|tripled|quadruple|twice|"
    r"quarter|quarters|third|thirds|hundred|thousand|lakh|lakhs|"
    r"crore|crores|million|millions|billion|billions)\b"
)

NUMBER_PATTERN = re.compile(r"(?<![A-Za-z0-9%])[-+]?₹?\d+(?:,\d+)*(?:\.\d+)?%?")


def _normalize_token(tok):
    """Strip commas, ₹ and % while preserving any leading minus sign."""
    cleaned = tok.replace(",", "").replace("₹", "").replace("%", "")
    if cleaned.startswith("+"):
        cleaned = cleaned[1:]
    return cleaned


def numbers(text):
    """Return normalized numeric strings extracted from text."""
    return {_normalize_token(m) for m in NUMBER_PATTERN.findall(text)}


def check_explanation(text, facts):
    """Verify every number in text matches an exact number in facts JSON,
    and no number words or multipliers appear. Returns (ok, reason)."""
    if not text or not text.strip():
        return False, "Empty explanation"
    if "_" in text:
        return False, "Contains raw JSON key underscore"

    word_match = re.search(NUMBER_WORDS, text, re.I)
    if word_match:
        return False, f"Contains number word or multiplier: '{word_match.group(0)}'"

    allowed = numbers(json.dumps(facts))
    found = numbers(text)
    extra = found - allowed
    if extra:
        return False, f"Unmatched number(s): {', '.join(sorted(extra))}"

    return True, "OK"


def is_safe(text, facts):
    ok, _ = check_explanation(text, facts)
    return ok

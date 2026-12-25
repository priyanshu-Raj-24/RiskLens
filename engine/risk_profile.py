PROFILES = [  # name, minimum score, equity %, fall tolerated %
    ("Conservative", 0, 30, 10),
    ("Moderate", 35, 50, 20),
    ("Growth", 55, 70, 30),
    ("Aggressive", 75, 85, 40),
]

Q10_LABELS = [
    "under 5%",
    "5 to under 15%",
    "15 to under 25%",
    "25 to under 35%",
    "35%+",
]

Q13_LABELS = [
    "0%",
    "up to 25%",
    "up to 50%",
    "up to 75%",
    "above 75%",
]

Q13_CAPS = [0, 25, 50, 75, 100]


def risk_profile(a):
    """a: 13 answers in question order, each integer 0 to 4."""
    if len(a) != 13 or any(
        isinstance(x, bool) or not isinstance(x, int) or x not in range(5) for x in a
    ):
        raise ValueError("Need 13 answers, each from 0 to 4")

    capacity = sum(a[:7]) / 28 * 100
    willingness = sum(a[7:]) / 24 * 100
    score = min(capacity, willingness)
    level = max(i for i, p in enumerate(PROFILES) if score >= p[1])

    q2, q3, q10, q13 = a[1], a[2], a[9], a[12]

    forced_reasons = []
    if q3 == 0:
        forced_reasons.append("emergency fund under 3 months")
    if q2 == 0:
        forced_reasons.append("horizon under 3 years")
    if forced_reasons:
        level = 0

    q10_profile_level = max(q10 - 1, 0)
    if q10_profile_level < level:
        level = q10_profile_level
        forced_reasons.append(f"largest one-year fall accepted ({Q10_LABELS[q10]})")

    name, _, profile_equity, tolerance = PROFILES[level]

    q13_cap = Q13_CAPS[q13]
    q10_cap = 10 if q10 == 0 else 100
    target = min(profile_equity, q13_cap, q10_cap)
    if q10 == 0:
        tolerance = 5

    cap_applied = target < profile_equity
    cap_reasons = []
    if q10 == 0 and target == q10_cap:
        cap_reasons.append(f"you accept a fall of {Q10_LABELS[q10]}")
    if q13 < 4 and target == q13_cap:
        cap_reasons.append(f"you are comfortable holding {Q13_LABELS[q13]} in stocks")

    cap_message = ""
    if cap_applied:
        answer_text = " and ".join(cap_reasons)
        cap_message = (
            f"Your profile is {name}, which usually means {profile_equity}% in stocks. "
            f"You told us {answer_text}, so we use {target}%."
        )
        if q10 == 0:
            cap_message += ' The 10% cap for "under 5%" is a design choice, not a guarantee.'

    return {
        "profile": name,
        "score": round(score, 1),
        "capacity": round(capacity, 1),
        "willingness": round(willingness, 1),
        "profile_equity": profile_equity,
        "target_equity": target,
        "tolerance": tolerance,
        "forced_reasons": forced_reasons,
        "cap_applied": cap_applied,
        "cap_message": cap_message,
    }


if __name__ == "__main__":
    print(risk_profile([4] * 13))
    print(risk_profile([4] * 9 + [0] + [4] * 3))

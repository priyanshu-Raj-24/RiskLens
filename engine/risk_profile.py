PROFILES = [  # name, minimum score, equity %, fall tolerated %
    ("Conservative", 0, 30, 10),
    ("Moderate", 35, 50, 20),
    ("Growth", 55, 70, 30),
    ("Aggressive", 75, 85, 40),
]

def risk_profile(a):
    """a: 13 answers in question order, each 0 to 4."""
    if len(a) != 13 or any(x not in range(5) for x in a):
        raise ValueError("Need 13 answers, each from 0 to 4")

    score = min(sum(a[:7]) / 28 * 100, sum(a[7:]) / 24 * 100)
    level = max(i for i, p in enumerate(PROFILES) if score >= p[1])

    q2, q3, q10, q13 = a[1], a[2], a[9], a[12]
    if q2 == 0 or q3 == 0:
        level = 0
    level = min(level, max(q10 - 1, 0))

    name, _, profile_equity, tolerance = PROFILES[level]
    target = min(profile_equity, [0, 25, 50, 75, 100][q13])
    if q10 == 0:
        target, tolerance = min(target, 10), 5

    return {"profile": name, "score": round(score, 1),
            "profile_equity": profile_equity,
            "target_equity": target, "tolerance": tolerance}

if __name__ == "__main__":
    print(risk_profile([4] * 13))
    print(risk_profile([4] * 9 + [0] + [4] * 3))
import math


def set_aside(holdings, amount):
    """Reserve emergency cash E from cash, then debt, then gold, then equity."""
    try:
        amount = float(amount)
    except (TypeError, ValueError):
        raise ValueError("Emergency cash must be zero or more")
    if not math.isfinite(amount) or amount < 0:
        raise ValueError("Emergency cash must be zero or more")

    total = sum(h["value"] for h in holdings)
    if amount >= total:
        gap = amount - total
        raise ValueError(
            "Keep this portfolio as cash. You are "
            f"₹{gap:,.0f} short of your emergency amount."
        )

    rows, left, taken = [dict(h) for h in holdings], amount, {}
    for kind in ("cash", "debt", "gold", "equity"):
        group = [r for r in rows if r["asset_class"] == kind]
        have = sum(r["value"] for r in group)
        taken[kind] = min(left, have)
        if taken[kind] and have > 0:
            for r in group:
                r["value"] *= 1 - taken[kind] / have
        left -= taken[kind]

    note = ""
    shortfall = taken["gold"] + taken["equity"]
    if shortfall > 0.005:
        note = (
            f"Your cash and debt are ₹{shortfall:,.0f} short of your emergency amount. "
            f"Sell ₹{taken['gold']:,.0f} of gold and ₹{taken['equity']:,.0f} of equity "
            "and keep it as cash."
        )

    return [r for r in rows if r["value"] > 0.005], note

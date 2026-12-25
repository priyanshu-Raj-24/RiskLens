import math

def set_aside(holdings, amount):
    if not math.isfinite(amount) or amount < 0:
        raise ValueError("Emergency cash must be zero or more")
    total = sum(h["value"] for h in holdings)
    if amount >= total:
        raise ValueError("Keep this portfolio as cash. You are "
                         f"₹{amount - total:,.0f} short of your emergency amount.")
    rows, left, taken = [dict(h) for h in holdings], amount, {}
    for kind in ("cash", "debt", "gold", "equity"):
        group = [r for r in rows if r["asset_class"] == kind]
        have = sum(r["value"] for r in group)
        taken[kind] = min(left, have)
        if taken[kind]:
            for r in group:
                r["value"] *= 1 - taken[kind] / have
        left -= taken[kind]
    note = ""
    if taken["gold"] + taken["equity"] > 0.005:
        note = (f"Sell ₹{taken['gold']:,.0f} of gold and ₹{taken['equity']:,.0f} "
                "of stocks and keep it as emergency cash.")
    return [r for r in rows if r["value"] > 0.005], note
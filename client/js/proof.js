(async () => {
  const out = document.getElementById("result");
  const load = (k) => JSON.parse(sessionStorage.getItem(k));
  try {
    const profile = load("profile");
    const res = await fetch("/api/fix", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ holdings: load("portfolio").holdings, profile,
        cash: Number(sessionStorage.getItem("cash")) }),
    });
    const d = await res.json();
    if (d.error) throw new Error(d.error);

    const b = d.before.fall, a = d.after.fall;
    const share = d.stats.before.equity_share, target = profile.target_equity;
    let text = `March 2020 fall: ${b}% before, ${a}% after.`;
    if (share > target && a < b)
      text = `In March 2020 your current mix would have fallen ${b}%. The new mix would have fallen ${a}%.`;
    else if (share < target && a > b)
      text = `This fix adds stocks to reach your ${target}% target, so it would have fallen more in March 2020: ${a}% against ${b}%. That is the cost of taking more risk, not added safety. If you cannot accept it, retake the risk questions.`;
    else if (a > b)
      text = `The new mix would have fallen more in March 2020: ${a}% against ${b}%. The stock changes did not help in this period.`;
    if (a > profile.tolerance)
      text += ` This is more than the ${profile.tolerance}% you said you accept.`;

    const row = (label, k) =>
      `${label}: fall ${d[k].fall}%, volatility ${d.stats[k].volatility}%, largest stock ${d.stats[k].largest}%, score ${d[k].score ?? "n/a"}`;
    out.textContent = [text, "", row("Before", "before"),
      row("Target stock share, same stock mix", "middle"),
      row("After", "after")].join("\n");
  } catch (err) {
    out.textContent = err.message;
  }
})();
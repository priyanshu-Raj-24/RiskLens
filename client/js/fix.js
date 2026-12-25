(async () => {
  const out = document.getElementById("result");
  const box = document.getElementById("explain");
  const load = (k) => JSON.parse(sessionStorage.getItem(k));
  const portfolio = load("portfolio");
  const profile = load("profile");
  if (!portfolio || !profile) {
    out.textContent = "Complete the profile and upload a portfolio first.";
    box.textContent = "";
    return;
  }

  const send = async (url) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ holdings: portfolio.holdings, profile,
        cash: Number(sessionStorage.getItem("cash")) }),
    });
    const d = await res.json();
    if (d.error) throw new Error(d.error);
    return d;
  };

  try {
    const d = await send("/api/fix");
    out.textContent = [
      ...(d.note ? [d.note, ""] : []),
      ...Object.entries(d.trades).map(([name, v]) =>
        `${v > 0 ? "Buy / add" : "Sell / reduce"} ${name}: ₹${Math.abs(v).toLocaleString("en-IN")}`),
      "", `March 2020 fall: ${d.before.fall}% before, ${d.after.fall}% after`,
      `Score: ${d.before.score ?? "n/a"} before, ${d.after.score ?? "n/a"} after`,
      "", ...d.relaxed,
    ].join("\n");
  } catch (err) {
    out.textContent = err.message;
  }

  try {
    const d = await send("/api/explain");
    box.textContent = `${d.text} (${d.source})`;
  } catch (err) {
    box.textContent = err.message;
  }
})();
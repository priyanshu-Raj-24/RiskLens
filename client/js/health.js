(async () => {
  const out = document.getElementById("result");
  const portfolio = JSON.parse(sessionStorage.getItem("portfolio"));
  const profile = JSON.parse(sessionStorage.getItem("profile"));
  if (!portfolio || !profile) {
    out.textContent = "Complete the profile and upload a portfolio first.";
    return;
  }
  try {
    const res = await fetch("/api/health", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ holdings: portfolio.holdings, profile,
        cash: Number(sessionStorage.getItem("cash")) }),
    });
    const d = await res.json();
    if (d.error) throw new Error(d.error);
    out.textContent = [
      ...(d.note ? [d.note, ""] : []),
      `Score: ${d.score ?? "not applicable"}`,
      `March 2020 fall: ${d.fall}% (you accept ${profile.tolerance}%)`,
      "", ...Object.entries(d.subscores).map(([k, v]) => `${k}: ${v}/100`),
      "", `Top risks: ${d.top_risks.join(", ")}`,
      "", `Prices: Yahoo Finance, as of ${d.as_of}`,
    ].join("\n");
  } catch (err) {
    out.textContent = err.message;
  }
})();
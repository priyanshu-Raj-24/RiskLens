(async () => {
  const out = document.getElementById("result");
  const load = (k) => JSON.parse(sessionStorage.getItem(k));
  try {
    const res = await fetch("/api/fix", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ holdings: load("portfolio").holdings,
        profile: load("profile"), cash: Number(sessionStorage.getItem("cash")) }),
    });
    const d = await res.json();
    if (d.error) throw new Error(d.error);
    out.textContent = [
      ...Object.entries(d.trades).map(([name, v]) =>
        `${v > 0 ? "Buy / add" : "Sell / reduce"} ${name}: ₹${Math.abs(v).toLocaleString("en-IN")}`),
      "", `March 2020 fall: ${d.before.fall}% before, ${d.after.fall}% after`,
      `Score: ${d.before.score ?? "n/a"} before, ${d.after.score ?? "n/a"} after`,
      "", ...d.relaxed,
    ].join("\n");
  } catch (err) {
    out.textContent = err.message;
  }
})();

(async () => {
  const load = (k) => JSON.parse(sessionStorage.getItem(k));
  const box = document.getElementById("explain");
  try {
    const res = await fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ holdings: load("portfolio").holdings,
        profile: load("profile"), cash: Number(sessionStorage.getItem("cash")) }),
    });
    const d = await res.json();
    if (d.error) throw new Error(d.error);
    box.textContent = `${d.text} (${d.source})`;
  } catch (err) {
    box.textContent = err.message;
  }
})();
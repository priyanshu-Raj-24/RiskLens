const Q = [
  ["Your age?", "Over 60|51–60|41–50|30–40|Under 30"],
  ["When will you need this money (years)?", "Under 3|3 to under 5|5 to under 7|7 to under 10|10+"],
  ["Emergency fund (months of expenses)?", "Under 3|3 to under 6|6 to under 9|9 to under 12|12+"],
  ["How stable is your income?", "None|Irregular|Variable|Mostly stable|Very secure"],
  ["Share of income you save?", "0% or less|Under 10%|10 to under 20%|20 to under 30%|30%+"],
  ["Share of income going to EMIs?", "Over 50%|Over 35 to 50%|Over 20 to 35%|1 to 20%|None"],
  ["People who depend on your income?", "4+|3|2|1|None"],
  ["Your portfolio falls 20%. You...", "Sell all|Sell some|Wait|Hold calmly|Buy more"],
  ["Main goal?", "Protect money|Income|Balance|Growth|Maximum growth"],
  ["Largest one-year fall you accept?", "Under 5%|5 to under 15%|15 to under 25%|25 to under 35%|35%+"],
  ["Investing experience?", "None|Deposits only|Funds under 3 years|Funds or stocks 3–7 years|Over 7 years"],
  ["Preferred one-year range?", "+7 / 0%|+10 / −5%|+15 / −10%|+22 / −18%|+30 / −28%"],
  ["Share of savings you're comfortable holding in stocks?", "0%|Up to 25%|Up to 50%|Up to 75%|Above 75%"],
];

document.getElementById("questions").innerHTML = Q.map(([q, opts], i) => `
  <label>${i + 1}. ${q}
    <select name="q${i}" required>
      <option value="">Choose</option>
      ${opts.split("|").map((o, v) => `<option value="${v}">${o}</option>`).join("")}
    </select>
  </label>`).join("");

document.getElementById("quiz").addEventListener("submit", async (e) => {
  e.preventDefault();
  const answers = Q.map((_, i) => Number(e.target[`q${i}`].value));
  const out = document.getElementById("result");
  out.textContent = "Checking...";

  let res, p;
  try {
    res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers }),
    });
    p = await res.json();
  } catch (err) {
    out.textContent = `Request failed (status ${res?.status ?? "none"}). Check both terminals.`;
    return;
  }

  if (!res.ok) {
    out.textContent = p.error;
    return;
  }

  sessionStorage.setItem("profile", JSON.stringify(p));
  sessionStorage.setItem("cash", document.getElementById("cash").value);
  out.innerHTML = `${p.profile}: ${p.target_equity}% in stocks, ${p.tolerance}% fall tolerated. <a href="upload.html">Upload portfolio</a>`;
});

const demo = document.createElement("button");
demo.type = "button";
demo.textContent = "Load demo answers";
demo.onclick = () => {
  document.querySelectorAll("#quiz select").forEach((s) => (s.value = "2"));
  document.getElementById("cash").value = 50000;
};
document.getElementById("quiz").prepend(demo);
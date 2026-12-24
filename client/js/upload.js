document.getElementById("file").addEventListener("change", async (e) => {
  const out = document.getElementById("result");
  const file = e.target.files[0];
  if (!file) return;
  try {
    const res = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csv: await file.text() }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    out.textContent = data.errors.length
      ? data.errors.join("\n")
      : `${data.holdings.length} holdings, total ₹${data.total.toLocaleString("en-IN")}`;
    if (!data.errors.length) sessionStorage.setItem("portfolio", JSON.stringify(data));
  } catch (err) {
    out.textContent = err.message;
  }
});
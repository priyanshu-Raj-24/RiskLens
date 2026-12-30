const dns = require("dns");
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch (_) {
  // Ignore DNS override failures in offline/restricted environments
}

require("dotenv").config();
const express = require("express");
const path = require("path");
const connectDB = require("./config/db");

const app = express();
app.use(express.json({ limit: "2mb" }));
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "../client/dashboard.html")));
app.use(express.static(path.join(__dirname, "../client")));

const ENGINE_URL = process.env.ENGINE_URL || "http://127.0.0.1:8000";

async function callEngine(res, route, body) {
  try {
    const r = await fetch(
      `${ENGINE_URL}${route}`,
      body !== undefined
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : undefined
    );
    if (!r.ok) {
      throw new Error(`Engine returned status ${r.status}. Check its terminal.`);
    }
    const data = await r.json();
    res.status(data && data.error ? 400 : 200).json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}

app.get("/api/test", (req, res) => callEngine(res, "/test"));
app.get("/api/sample", (req, res) => callEngine(res, "/sample"));
app.get("/api/universe", (req, res) => callEngine(res, "/universe"));
app.get("/api/search", (req, res) => {
  const q = encodeURIComponent(String(req.query.q || ""));
  const limit = encodeURIComponent(String(req.query.limit || 20));
  callEngine(res, `/search?q=${q}&limit=${limit}`);
});
app.post("/api/stock/ensure", (req, res) => callEngine(res, "/stock/ensure", req.body));
app.post("/api/profile", (req, res) => callEngine(res, "/profile", req.body));
app.post("/api/upload", (req, res) => callEngine(res, "/upload", req.body));
app.post("/api/health", (req, res) => callEngine(res, "/health", req.body));
app.post("/api/insights", (req, res) => callEngine(res, "/insights", req.body));
app.post("/api/fix", (req, res) => callEngine(res, "/fix", req.body));
app.post("/api/explain", (req, res) => callEngine(res, "/explain", req.body));
app.post("/api/analytics", (req, res) => callEngine(res, "/analytics", req.body));
app.post("/api/consensus", (req, res) => callEngine(res, "/consensus", req.body));

app.use("/api", (req, res) =>
  res.status(404).json({ error: `No route: ${req.method} ${req.originalUrl}` })
);

app.listen(process.env.PORT || 3000, () => console.log("Server running on port " + (process.env.PORT || 3000)));

if (process.env.MONGODB_URI) {
  connectDB()
    .then(() => console.log("MongoDB connected"))
    .catch((e) => console.error("MongoDB failed (demo still works):", e.message));
} else {
  console.log("MONGODB_URI not set (running in offline demo mode)");
}

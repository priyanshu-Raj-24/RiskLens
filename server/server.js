const dns = require("dns");
dns.setServers(["8.8.8.8", "1.1.1.1"]);

require("dotenv").config();
const express = require("express");
const path = require("path");
const connectDB = require("./config/db");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "../client")));

async function callEngine(res, route, body) {
  try {
    const r = await fetch(`http://127.0.0.1:8000${route}`, body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error("Engine error, check its terminal");
    res.json(await r.json());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}

app.get("/api/test", (req, res) => callEngine(res, "/test"));
app.post("/api/profile", (req, res) => callEngine(res, "/profile", req.body));
app.post("/api/upload", (req, res) => callEngine(res, "/upload", req.body));
app.post("/api/health", (req, res) => callEngine(res, "/health", req.body));
app.post("/api/fix", (req, res) => callEngine(res, "/fix", req.body));
app.post("/api/explain", (req, res) => callEngine(res, "/explain", req.body));

app.use("/api", (req, res) =>
  res.status(404).json({ error: `No route: ${req.method} ${req.originalUrl}` }));

app.listen(process.env.PORT || 3000, () => console.log("Server running"));

connectDB()
  .then(() => console.log("MongoDB connected"))
  .catch((e) => console.error("MongoDB failed (demo still works):", e.message));
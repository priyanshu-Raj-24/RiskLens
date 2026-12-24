const dns = require("dns");
dns.setServers(["8.8.8.8", "1.1.1.1"]);

require("dotenv").config();
const express = require("express");
const path = require("path");
const connectDB = require("./config/db");

const app = express();
app.use(express.static(path.join(__dirname, "../client")));

app.get("/api/test", async (req, res) => {
  try {
    const r = await fetch("http://127.0.0.1:8000/test");
    if (!r.ok) throw new Error("Engine error, check its terminal");
    res.json({ mongodb: "connected", ...(await r.json()) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

connectDB()
  .then(() => app.listen(process.env.PORT || 3000, () => console.log("Server running")))
  .catch((e) => console.error("MongoDB failed:", e.message));
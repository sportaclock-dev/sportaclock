import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { mountBoard } from "./board.js";
import { startIceland } from "./iceland.js";
import { mountNflIs } from "./nfl-is/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// Don't announce the framework, and tell browsers to come straight to
// https for a year (Railway already redirects http; this skips the hop).
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set("Strict-Transport-Security", "max-age=31536000");
  next();
});

// Every sport, one list: see board.js.
startIceland();
mountBoard(app);

// YNWA grew up here and moved to its own domain. Old links and bookmarks
// (the page, the archive, anything under it) land on ynwa.is.
app.get(["/ynwa", "/ynwa/*"], (req, res) => res.redirect(301, "https://ynwa.is/"));

// NFL á íslensku — a separate product staged at /nfl. board.js reads its
// scores, so the two never ask ESPN for the same thing twice.
mountNflIs(app);

// Serve the built frontend
app.use(express.static(path.join(__dirname, "dist")));
// A page still open from before December 2026 asks the old routes. Without
// this the catch-all below would answer it with HTML.
app.use("/api", (req, res) => res.status(404).json({ enabled: false, reason: "Gone. Reload the page." }));
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "dist", "index.html"));
});

app.listen(PORT, () => {
  console.log(`Sportaclock running on port ${PORT}`);
});

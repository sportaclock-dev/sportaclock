import fs from "fs";
import path from "path";
import { SPORTS, parseRoute } from "./src/routes.js";
/* ============================================================
   pages.js — index.html for every address of the site.

   The page is drawn in the browser, but its title, description and
   canonical address must be right in the HTML itself: that is all a search
   engine or a link preview looks at. Without this, every sport page would
   say it is a copy of the front page.
   ============================================================ */
const HOME = "https://www.sportaclock.com/";

export function pageHtml(html, url) {
  const r = parseRoute(url);
  if (r.page !== "sport" && r.page !== "team") return html;
  const name = SPORTS[r.sport];
  const title = r.page === "sport" ? `${name} — Sportaclock` : `${name} team — Sportaclock`;
  const about = r.page === "team"
    ? "Latest results, coming games, where to watch, league position and squad."
    : r.sport === "darts" ? "The big PDC tournaments: dates, sessions and where to watch."
    : r.sport === "ufc" ? "The latest UFC results, coming cards and where to watch."
    : `${name}: tables, latest results, what's coming up and where to watch.`;
  // parseRoute only lets a-z, 0-9 and dashes through, so this is safe in HTML.
  const address = HOME + url.replace(/^\/|\/$/g, "");
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replaceAll(`"${HOME}"`, `"${address}"`)
    .replace(/(property="og:title" content=")[^"]*/, `$1${title}`)
    .replace(/(name="twitter:title" content=")[^"]*/, `$1${title}`)
    .replace(/((?:name|property)="(?:og:|twitter:)?description"\s+content=")[^"]*/g, `$1${about}`);
}

export function mountPages(app, dist) {
  let html = null;
  // NFL á íslensku lived under /nfl until December 2026. Its team pages,
  // articles and glossary are gone; their addresses lead to the NFL page.
  app.get("/nfl/*", (req, res, next) => (parseRoute(req.path).page === "unknown" ? res.redirect(301, "/nfl") : next()));
  app.get("*", (req, res) => {
    html = html || fs.readFileSync(path.join(dist, "index.html"), "utf8");
    res.status(parseRoute(req.path).page === "unknown" ? 404 : 200)
      .set("Cache-Control", "no-cache").type("html").send(pageHtml(html, req.path));
  });
}

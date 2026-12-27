process.env.TZ = "Atlantic/Reykjavik";
import { test } from "node:test";
import assert from "node:assert/strict";
import { f1Table, footballTable, golfEvent, ground, honours, nbaConference, nflDivision, pickStars, squad, star, starList } from "../sports.js";
import { pageHtml } from "../pages.js";
import { parseRoute, teamPath } from "../src/routes.js";
import { byDay, coming, dateSpan, form, played, tournaments } from "../src/schedule.js";

const entry = (id, name, stats, note) => ({
  team: { id, shortDisplayName: name }, note: note && { description: note },
  stats: Object.entries(stats).map(([k, v]) => ({ name: k, value: Number(v), displayValue: String(v) })),
});

test("football table: by rank, with what the place leads to", () => {
  const s = (rank, points, gd) => ({ rank, points, gamesPlayed: 17, wins: 8, ties: 6, losses: 3, pointDifferential: gd });
  const t = footballTable("Champions League", [
    entry("1", "Out", s(25, 4, "-7"), "Eliminated"), entry("2", "Man Utd", s(20, 8, "+1"), "Knockout phase playoffs - unseeded"),
    entry("364", "Liverpool", s(7, 13, "+5"), "Qualifies for round of 16")]);
  assert.deepEqual(t.rows.map((r) => [r.name, r.zone]),
    [["Liverpool", "Round of 16"], ["Man United", "Play-offs"], ["Out", "Out as it stands"]]);
  assert.deepEqual(t.rows[2].cells, [17, 8, 6, 3, "−7", 4]);
  assert.equal(t.rows[0].cells.length, t.columns.length);
});

test("NFL division and NBA conference are sorted, whatever order ESPN sends", () => {
  const n = (w, l, pct, seed) => ({ wins: w, losses: l, ties: 0, winPercent: pct, playoffSeed: seed, pointDifferential: "+1", streak: "W1" });
  const d = nflDivision("NFC East", [entry("6", "Cowboys", n(5, 9, 0.357, 12)), entry("21", "Eagles", n(4, 11, 0.267, 14)),
    entry("19", "Giants", n(8, 5, 0.6, 4))]);
  assert.deepEqual(d.rows.map((r) => [r.rank, r.id, r.name]), [[1, "nfl-19", "Giants"], [2, "nfl-6", "Cowboys"], [3, "nfl-21", "Eagles"]]);
  assert.equal(d.rows[2].line, "4–11, seed 14 in the NFC");
  const c = nbaConference("Western Conference", [entry("2", "B", n(5, 27, 0.156, 11)), entry("13", "Lakers", n(23, 8, 0.74, 1))]);
  assert.deepEqual(c.rows.map((r) => [r.name, r.zone]), [["Lakers", "Playoffs"], ["B", ""]]);
});

test("F1: points per race, without the races that weren't run", () => {
  const t = f1Table("Drivers", [{ athlete: { id: "1", displayName: "Kimi Antonelli" }, stats: [
    { name: "rank", value: 1 }, { name: "championshipPts", value: 442 },
    { name: "AUS", abbreviation: "AUS", played: true, displayValue: "18" }, { name: "BRN", abbreviation: "BRN", played: false, displayValue: " " }] }]);
  assert.deepEqual([t.rows[0].cells, t.rows[0].detail], [[442], [["AUS", "18"]]]);
});

test("golf: ties share a place, except at the top where a play-off settled it", () => {
  const ev = (scores, more = {}) => ({ id: "1", name: "RSM", date: "2026-11-19T05:00Z", status: { type: { state: "post", name: "STATUS_FINAL" } },
    competitions: [{ competitors: scores.map((score, i) => ({ order: i + 1, score, athlete: { displayName: `P${i + 1}` } })) }], ...more });
  assert.deepEqual(golfEvent(ev(["-16", "-16", "-16"])).top.map((t) => t.pos), [1, 2, 2]);
  assert.deepEqual(golfEvent(ev(["-22", "-20", "-14"])).top.map((t) => [t.pos, t.score]), [[1, "−22"], [2, "−20"], [3, "−14"]]);
  assert.equal(golfEvent(ev([], { status: { type: { state: "post", name: "STATUS_CANCELED" } } })), null);
});

test("a squad without scores has no goals in it", () => {
  const data = { athletes: [{ id: "1", jersey: "9", displayName: "Isak", age: 27, position: { abbreviation: "F" }, injuries: [{ status: "Out" }],
    statistics: { splits: { categories: [{ stats: [{ name: "totalGoals", value: 7 }, { name: "appearances", value: 16 }] }] } } }] };
  const [g] = squad("football", data);
  assert.deepEqual([g.name, g.rows[0].cells, g.rows[0].tag], ["Forwards", [27, 16, 7, ""], "Out"]);
  const [h] = squad("football", data, false);
  assert.deepEqual([h.columns.map((c) => c.h), h.rows[0].cells], [["Age"], [27]]);
  assert.deepEqual(squad("nba", null), []);
});

test("a team's ground is where it plays its home games", () => {
  const e = (home, fullName, neutralSite = false) => ({ competitions: [{ neutralSite, venue: { fullName }, competitors: [{ homeAway: "home", team: { id: home } }] }] });
  assert.equal(ground({ events: [e("9", "Tokyo Dome", true), e("9", "Tokyo Dome", true), e("2", "TD Garden"), e("2", "TD Garden"), e("9", "Chase Center")] }, "9"), "Chase Center");
  assert.equal(ground(null, "9"), "");
});

test("NBA stars: an injured great is one, three lucky games are not", () => {
  const p = (id, salary, more = {}) => ({ id, displayName: id, age: 27, position: { displayName: "Center" }, contract: { salary }, ...more });
  const l = (id, gamesPlayed, avgPoints) => ({ athlete: { id }, statistics: [{ stats: Object.entries({ gamesPlayed, avgPoints, avgRebounds: 4, avgAssists: 2 }).map(([name, value]) => ({ name, value })) }] });
  const list = starList({ athletes: [p("best", 50e6), p("lucky", 0), p("hurt", 42e6, { injuries: [{ status: "Out" }] }), p("solid", 3e6), p("bench", 2e6)] },
    { results: [{ leaders: [l("best", 30, 30), l("lucky", 3, 40), l("solid", 28, 17), l("bench", 30, 4), l("sold", 30, 35)] }] });
  const awards = new Map([["best", [{ name: "MVP", seasons: ["2026", "2025"] }, { name: "Finals MVP", seasons: ["2025"] }, { name: "All-NBA 1st Team", seasons: ["2026"] }, { name: "All-NBA 2nd Team", seasons: ["2023"] }]],
    ["hurt", [{ name: "All-NBA 3rd Team", seasons: ["2026"] }]]]);
  const stars = pickStars(list, awards, 2027);
  assert.deepEqual(stars.map((x) => x.p.id), ["best", "hurt", "solid"]);
  assert.deepEqual(star(stars[0], true), { id: "best", name: "best", about: "Centre, 27", tag: "", honours: ["2× MVP", "Finals MVP 2025", "2× All-NBA"], avg: ["30.0", "4.0", "2.0"] });
  assert.equal(star(stars[1], true).avg, null);
  const hidden = star(stars[0], false);
  assert.deepEqual([hidden.honours, "avg" in hidden], [["2× MVP", "2× All-NBA"], false]);
  assert.deepEqual(honours([{ name: "Bob Cousy Award", seasons: ["2018"] }]), []);
});

test("addresses: a team's number counts, and the old Icelandic ones are unknown", () => {
  assert.deepEqual(parseRoute("/"), { page: "today" });
  assert.deepEqual(parseRoute("/nfl/"), { page: "sport", sport: "nfl" });
  assert.deepEqual(parseRoute("/football/liverpool-364"), { page: "team", sport: "football", id: "364" });
  for (const p of ["/nfl/lid/phi", "/nfl/leikir", "/nfl/greinar/hvad-er-blitz", "/ufc/x-1", "/tennis", "/football/x\"><b>-1"]) {
    assert.equal(parseRoute(p).page, "unknown", p);
  }
  for (const [team, path] of [[{ id: "364", name: "Liverpool" }, "/football/liverpool-364"], [{ id: "nba-20", name: "76ers" }, "/nba/76ers-20"],
    [{ id: "9", name: "Bodo/Glimt" }, "/football/bodo-glimt-9"], [{ id: "1068", name: "Atlético" }, "/football/atletico-1068"]]) {
    assert.equal(teamPath(team), path);
    assert.equal(parseRoute(path).page, "team");
  }
  assert.equal(teamPath({ id: "is-KR", name: "KR" }), null);
});

test("each page has its own title and canonical address", () => {
  const html = `<title>S</title><link rel="canonical" href="https://www.sportaclock.com/" /><meta property="og:title" content="S" /><meta
    property="og:description"
    content="old" />`;
  const out = pageHtml(html, "/nfl/");
  assert.match(out, /<title>NFL — Sportaclock<\/title>/);
  assert.match(out, /href="https:\/\/www\.sportaclock\.com\/nfl"/);
  assert.doesNotMatch(out, /old/);
  assert.equal(pageHtml(html, "/"), html);
});

const g = (id, start, state, h, a, score = null) => ({ id, start, state, sport: "football", tbc: false,
  home: { id: h, name: h }, away: { id: a, name: a }, score });
test("form is read from the team's own side, shoot-outs included", () => {
  const games = [g("1", "2026-12-01T20:00Z", "post", "me", "x", { h: 2, a: 0 }), g("2", "2026-12-05T20:00Z", "post", "x", "me", { h: 1, a: 0 }),
    g("3", "2026-12-09T20:00Z", "post", "x", "me", { h: 1, a: 1, pens: { h: 3, a: 4 } }), g("4", "2026-12-12T20:00Z", "post", "me", "x", { h: 0, a: 0, pens: null }),
    g("5", "2026-12-30T20:00Z", "pre", "me", "x"), g("6", "2026-12-13T20:00Z", "post", "y", "x", { h: 9, a: 0 })];
  assert.deepEqual(form(games, "me").map((f) => f.how), ["W", "L", "W", "D"]);
  assert.deepEqual(form(games.map(({ score, ...x }) => x), "me"), []); // hidden
  assert.equal(played(games)[0].id, "6");
  assert.deepEqual(byDay(played(games)).map((d) => d.key).slice(0, 2), ["2026-12-13", "2026-12-12"]);
});

test("F1 practice is not among the results, and darts days become tournaments", () => {
  const s = (round, state) => ({ sport: "f1", round, state, start: "2027-03-12T11:30:00Z" });
  assert.deepEqual(coming([s("Practice 1", "pre"), s("Qualifying", "pre"), s("Race", "pre")]).map((g) => g.round), ["Qualifying", "Race"]);
  assert.deepEqual(played([s("Practice 1", "post"), s("Qualifying", "post"), s("Sprint", "post")]).map((g) => g.round), ["Sprint"]);
  const d = (title, start, state = "pre") => ({ sport: "darts", title, venue: "V", start, tbc: true, state });
  const t = tournaments([d("Old", "2026-12-01T05:00:00Z", "post"), d("Masters", "2027-01-27T05:00:00Z"), d("Masters", "2027-01-31T05:00:00Z")], Date.parse("2027-01-10T12:00Z"));
  assert.deepEqual(t.map((x) => [x.title, x.when]), [["Masters", "27–31 Jan"]]);
  assert.equal(tournaments([d("Worlds", "2026-12-27T12:30:00Z"), d("Worlds", "2027-01-03T20:00:00Z")], Date.parse("2026-12-28T12:00Z"))[0].when, "Until 3 Jan");
  assert.equal(dateSpan("2027-09-27", "2027-10-03"), "27 Sept – 3 Oct");
});

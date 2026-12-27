import { cached, espn, num, orThrow, HOUR, MIN } from "./source.js";
import { clubName } from "./board.js";
import { getGolf } from "./golf.js";
import { SPORT_IDS, TEAM_SPORTS } from "./src/routes.js";
/* ============================================================
   sports.js — what the sport pages and team pages show beside the games.

     GET /api/sport/:sport      tables, and golf's latest winners
     GET /api/team/:sport/:id   one team: where it stands and its squad

   The games themselves are not here. The page already has them all from
   /api/board and picks out the ones it needs.

   HIDE SCORES: a table is the sum of the results, so with ?scores=0 no
   table, no standing and no goal tally is sent. As in board.js, it is
   withheld here and not in the page.

   Everything is asked for when somebody opens a page, never at boot.
   ============================================================ */
const STANDINGS = "https://site.api.espn.com/apis/v2/sports";

const stat = (e, name) => e.stats?.find((s) => s.name === name);
const val = (e, name) => num(stat(e, name)?.value);
const minus = (s) => String(s ?? "").replace("-", "−");
const text = (e, name) => String(stat(e, name)?.displayValue ?? "").trim();
const nth = (n) => {
  const t = n % 100;
  return n + (t > 10 && t < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
};

/* A table is { name, columns, rows }. A column marked `opt` is dropped where
   there is no room for it. A row's `zone` is what its place leads to. */
const col = (h, opt = false) => ({ h, opt });

/* ---------- football ---------- */
// ESPN calls the bottom twelve "Eliminated" from the first matchday on.
const zoneName = (d = "") => (/round of 16/i.test(d) ? "Round of 16"
  : /playoffs/i.test(d) ? "Play-offs" : /eliminated/i.test(d) ? "Out as it stands" : d);

export function footballTable(name, entries) {
  return {
    name,
    columns: [col("P"), col("W", true), col("D", true), col("L", true), col("GD"), col("Pts")],
    rows: entries.map((e) => ({
      id: String(e.team.id),
      name: clubName(e.team),
      logo: e.team.logos?.[0]?.href || null,
      rank: val(e, "rank"),
      zone: zoneName(e.note?.description),
      cells: [val(e, "gamesPlayed"), val(e, "wins"), val(e, "ties"), val(e, "losses"),
        minus(text(e, "pointDifferential")), val(e, "points")],
      line: `${val(e, "points")} points from ${val(e, "gamesPlayed")} games, W${val(e, "wins")} D${val(e, "ties")} L${val(e, "losses")}`,
    })).sort((a, b) => a.rank - b.rank),
  };
}

const league = (key, slug, name) => cached(`table:${key}`, 10 * MIN, async () => {
  const entries = (await espn(`${STANDINGS}/soccer/${slug}/standings`)).children?.[0]?.standings?.entries || [];
  if (!entries.length) throw new Error("empty table");
  return { name, tables: [footballTable(name, entries)] };
});

/* ---------- NFL and NBA ---------- */
const usTeam = (sport, e) => ({
  id: `${sport}-${e.team.id}`,
  name: e.team.shortDisplayName || e.team.displayName,
  logo: e.team.logos?.[0]?.href || null,
});

// ESPN's order inside a division means nothing, so it is sorted here. The
// playoff seed carries the league's own tie-breaks.
export function nflDivision(name, entries) {
  const sorted = [...entries].sort((a, b) =>
    val(b, "winPercent") - val(a, "winPercent") || val(a, "playoffSeed") - val(b, "playoffSeed"));
  return {
    name,
    columns: [col("W"), col("L"), col("T"), col("Pct", true), col("Diff", true), col("Streak")],
    rows: sorted.map((e, i) => ({
      ...usTeam("nfl", e),
      rank: i + 1,
      zone: "",
      cells: [val(e, "wins"), val(e, "losses"), val(e, "ties"), text(e, "winPercent"),
        minus(text(e, "pointDifferential")), text(e, "streak").replace(/^-$/, "–")],
      line: `${[val(e, "wins"), val(e, "losses"), val(e, "ties") || null].filter((x) => x != null).join("–")}, seed ${val(e, "playoffSeed")} in the ${name.split(" ")[0]}`,
    })),
  };
}

const nfl = () => cached("table:nfl", 10 * MIN, async () => {
  // level=3 is what splits a conference into its divisions.
  const data = await espn(`${STANDINGS}/football/nfl/standings?level=3`);
  const groups = (data.children || []).map((c) => ({
    name: c.abbreviation || (c.name.startsWith("American") ? "AFC" : "NFC"),
    tables: (c.children || []).map((d) => nflDivision(d.name, d.standings?.entries || [])),
  }));
  if (groups.flatMap((g) => g.tables).flatMap((t) => t.rows).length < 32) throw new Error("fewer than 32 teams");
  return groups;
});

export function nbaConference(name, entries) {
  return {
    name,
    columns: [col("W"), col("L"), col("Pct", true), col("GB"), col("Last 10", true), col("Streak")],
    rows: entries.map((e) => {
      const rank = val(e, "playoffSeed");
      return {
        ...usTeam("nba", e),
        rank,
        zone: rank <= 6 ? "Playoffs" : rank <= 10 ? "Play-in" : "",
        cells: [val(e, "wins"), val(e, "losses"), text(e, "winPercent"), text(e, "gamesBehind").replace(/^-$/, "–"),
          text(e, "Last Ten Games").replace("-", "–"), text(e, "streak")],
        line: `${val(e, "wins")}–${val(e, "losses")}`,
      };
    }).sort((a, b) => a.rank - b.rank),
  };
}

const nba = () => cached("table:nba", 10 * MIN, async () => {
  const data = await espn(`${STANDINGS}/basketball/nba/standings`);
  const groups = (data.children || []).map((c) => ({
    name: c.name.replace(" Conference", ""),
    tables: [nbaConference(c.name, c.standings?.entries || [])],
  }));
  if (!groups.some((g) => g.tables[0].rows.length)) throw new Error("empty table");
  return groups;
});

/* ---------- Formula 1 ----------
   The points of every race are in the same answer. They are sent along and
   open under the driver's name. */
export function f1Table(name, entries) {
  return {
    name,
    columns: [col("Pts")],
    rows: entries.map((e) => ({
      id: String((e.athlete || e.team).id),
      name: (e.athlete || e.team).displayName,
      logo: e.athlete?.flag?.href || null,
      rank: val(e, "rank"),
      zone: "",
      cells: [val(e, "championshipPts") ?? val(e, "points") ?? 0],
      detail: e.stats.filter((s) => s.played && String(s.displayValue ?? "").trim())
        .map((s) => [s.abbreviation, String(s.displayValue).trim()]),
    })).sort((a, b) => a.rank - b.rank),
  };
}

const f1 = () => cached("table:f1", 30 * MIN, async () => {
  const groups = ((await espn(`${STANDINGS}/racing/f1/standings`)).children || []).map((c) => {
    const name = c.name.replace(" Standings", "").replace(/r$/, "rs");
    return { name, tables: [f1Table(`${name}, ${c.standings?.season || ""}`.replace(/, $/, ""), c.standings?.entries || [])] };
  }).filter((g) => g.tables[0].rows.length);
  if (!groups.length) throw new Error("empty table");
  return groups;
});

/* ---------- golf ---------- */
async function golfRanking() {
  const golf = await cached("golf", 5 * MIN, orThrow(getGolf));
  const rows = (golf?.rankings || []).slice(0, 50).map((r) => ({
    id: r.player,
    name: r.player,
    logo: null,
    rank: r.rank,
    zone: "",
    cells: [!r.movement ? "–" : r.movement > 0 ? `+${r.movement}` : minus(r.movement)],
  }));
  return rows.length ? [{ name: "World ranking", tables: [{ name: "World ranking", columns: [col("This week")], rows }] }] : null;
}

/* The three best in a tournament. ESPN numbers ties 2 and 3; both are second.
   Equal scores at the very top were settled in a play-off, so there the
   order stands. */
export function golfEvent(ev) {
  const state = ev.status?.type?.state;
  if (/CANCEL|POSTPONED/.test(ev.status?.type?.name || "") || state === "pre" || /Q-School/i.test(ev.name)) return null;
  const list = (ev.competitions?.[0]?.competitors || []).slice().sort((a, b) => a.order - b.order).slice(0, 3);
  if (!list.length) return null;
  const top = [];
  for (const [i, c] of list.entries()) {
    const score = String(typeof c.score === "object" ? c.score?.displayValue ?? "" : c.score ?? "");
    const before = top[i - 1];
    top.push({
      pos: i > 1 && before.raw === score ? before.pos : i + 1,
      name: c.athlete?.displayName || c.team?.displayName || "",
      raw: score,
      score: minus(score),
    });
  }
  return {
    id: String(ev.id), title: ev.name, start: ev.date, end: ev.endDate || ev.date,
    live: state === "in",
    top: top.map(({ raw, ...t }) => t),
  };
}

/* A year of golf is a 32 MB answer, because every hole of every player is in
   it. A month is one or two, and three months are plenty of "latest". */
async function golfWinners() {
  const now = new Date();
  const lists = [];
  for (const back of [0, 1, 2]) {
    const m = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7).replace("-", "");
    lists.push(await cached(`golf:${m}`, back ? 24 * HOUR : 30 * MIN, async () =>
      ((await espn(`golf/pga/scoreboard?dates=${m}`)).events || []).map(golfEvent).filter(Boolean)));
  }
  return lists.flatMap((l) => l || []).sort((a, b) => Date.parse(b.end) - Date.parse(a.end));
}

/* ---------- a sport ---------- */
const TABLES = {
  football: async () => (await Promise.all([
    league("pl", "eng.1", "Premier League"), league("cl", "uefa.champions", "Champions League"),
  ])).filter(Boolean),
  nfl, nba, f1, golf: golfRanking,
};

export async function getSport(sport, show) {
  // Winners first: they take the longest, and neither waits for the other.
  const [events, groups] = await Promise.all([
    sport === "golf" ? golfWinners() : [],
    show && TABLES[sport] ? TABLES[sport]() : [],
  ]);
  return {
    hidden: !show,
    failed: show && Boolean(TABLES[sport]) && !groups?.length,
    groups: groups || [],
    events: show ? events : events.map(({ top, ...e }) => e),
  };
}

/* ---------- a team ---------- */
// One team at a time with a breath between, so a crawler walking a hundred
// team pages can't fire a burst that trips the breaker in espn.js.
let line = Promise.resolve();
const queued = (load) => {
  const run = line.then(load);
  line = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 300)));
  return run;
};

const GROUPS = {
  football: { G: "Goalkeepers", D: "Defenders", M: "Midfielders", F: "Forwards" },
  nba: { G: "Guards", F: "Forwards", C: "Centres" },
  nfl: { offense: "Offence", defense: "Defence", specialTeam: "Special teams", injuredReserveOrOut: "Injured or out", practiceSquad: "Practice squad" },
};
const cm = (inches) => (num(inches) ? `${Math.round(num(inches) * 2.54)} cm` : "");

export function squad(sport, data, show = true) {
  const names = GROUPS[sport];
  const list = data?.athletes || [];
  // NFL comes grouped, the other two as one list.
  const by = sport === "nfl" ? list.map((g) => [g.position, g.items || []])
    : Object.keys(names).map((k) => [k, list.filter((p) => (p.position?.abbreviation || "")[0] === k)]);
  const tally = (p, n) => p.statistics?.splits?.categories?.flatMap((c) => c.stats || []).find((s) => s.name === n)?.value ?? "";
  const columns = sport === "football" ? (show ? [col("Age"), col("Apps"), col("Goals"), col("Assists", true)] : [col("Age")])
    : sport === "nba" ? [col("Age"), col("Height")] : [col("Pos"), col("Age"), col("Height", true)];
  return by.filter(([k, l]) => names[k] && l.length).map(([k, l]) => ({
    name: names[k],
    columns,
    rows: l.map((p) => ({
      id: String(p.id),
      rank: p.jersey || "",
      name: p.displayName || p.fullName || "",
      tag: p.injuries?.[0]?.status || "",
      cells: sport === "football"
        ? [p.age ?? "", ...(show ? [tally(p, "appearances"), tally(p, "totalGoals"), tally(p, "goalAssists")] : [])]
        : sport === "nba" ? [p.age ?? "", cm(p.height)] : [p.position?.abbreviation || "", p.age ?? "", cm(p.height)],
    })).sort((a, b) => (num(a.rank) ?? 999) - (num(b.rank) ?? 999)),
  }));
}

const PATH = { nfl: "football/nfl", nba: "basketball/nba" };

/* ---------- the stars of an NBA team ----------
   For somebody who doesn't know the players. Averages alone miss the ones
   who are injured, and wages miss the young, so it takes three things:

     - points, rebounds and assists per game, added up
     - half the salary in millions, for whoever has barely played
     - a lift for the big honours, more if they are recent */
const BIO = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes";
const HONOURS = [
  ["MVP", /^MVP$/, true], ["Finals MVP", /^Finals MVP$/, true],
  ["Defensive Player of the Year", /^Defensive Player of the Year$/, true], ["All-NBA", /^All-NBA /, true],
  ["Rookie of the Year", /^Rookie of the Year$/], ["Sixth Man of the Year", /^Sixth Man/],
  ["Most Improved Player", /^Most Improved/], ["All-Defensive", /^All-Defensive/],
];

export function honours(awards = []) {
  return HONOURS.flatMap(([name, re, big]) => {
    const years = awards.filter((a) => re.test(a.name)).flatMap((a) => a.seasons || []).map(Number).sort((a, b) => b - a);
    return years.length ? [{ name, big: Boolean(big), last: years[0], text: years.length > 1 ? `${years.length}× ${name}` : `${name} ${years[0]}` }] : [];
  });
}

export function starList(roster, stats) {
  const by = new Map((stats.results?.[0]?.leaders || []).map((l) =>
    [String(l.athlete.id), Object.fromEntries((l.statistics || []).flatMap((c) => c.stats || []).map((s) => [s.name, s.value]))]));
  const most = Math.max(0, ...[...by.values()].map((s) => s.gamesPlayed || 0));
  return (roster.athletes || []).map((p) => {
    const s = by.get(String(p.id)) || {};
    const wage = (p.contract?.salary || 0) / 2e6;
    const made = (s.avgPoints || 0) + (s.avgRebounds || 0) + (s.avgAssists || 0);
    // Three good games say nothing about a season.
    return { p, s, wage, worth: s.gamesPlayed && s.gamesPlayed >= most / 5 ? Math.max(made, wage) : wage };
  });
}

export function pickStars(list, awards, season, count = 3) {
  return list.map((x) => {
    const won = honours(awards.get(String(x.p.id)));
    const last = Math.max(0, ...won.filter((h) => h.big).map((h) => h.last));
    return { ...x, won, worth: x.worth + (last >= season - 3 ? 10 : last ? 5 : 0) };
  }).sort((a, b) => b.worth - a.worth).slice(0, count);
}

const teamStars = (key, id, roster) => cached(`stars:${key}`, 12 * HOUR, () => queued(async () => {
  const stats = await espn(`${PATH.nba}/teams/${id}/athletes/statistics`);
  const list = starList(roster, stats);
  if (!list.some((x) => x.worth)) throw new Error("no numbers");
  // Honours are one call per player, so only for those who could be picked.
  const could = [...new Set([
    ...[...list].sort((a, b) => b.worth - a.worth).slice(0, 5), ...[...list].sort((a, b) => b.wage - a.wage).slice(0, 4),
  ])];
  const awards = new Map();
  for (let i = 0; i < could.length; i += 3) {
    await Promise.all(could.slice(i, i + 3).map(async ({ p }) =>
      awards.set(String(p.id), await cached(`honours:${p.id}`, 7 * 24 * HOUR, async () => (await espn(`${BIO}/${p.id}/bio`)).awards || []) || [])));
  }
  return pickStars(could, awards, stats.season?.year || new Date().getFullYear());
}));

export const star = ({ p, s, won }, show) => ({
  id: String(p.id),
  name: p.displayName,
  about: [(p.position?.displayName || "").replace("Center", "Centre"), p.age, p.experience?.years === 0 && "rookie"].filter(Boolean).join(", "),
  tag: p.injuries?.[0]?.status || "",
  // Finals MVP names the champions, near enough.
  honours: won.filter((h) => show || h.name !== "Finals MVP").slice(0, 3).map((h) => h.text),
  ...(show && { avg: s.gamesPlayed ? [s.avgPoints, s.avgRebounds, s.avgAssists].map((n) => (n || 0).toFixed(1)) : null }),
});

/* Where a team plays: the ground most of its home games are on. The one on
   ESPN's own team page can be years out of date (Oracle Arena, for a team that
   left it in 2019). */
export function ground(schedule, id) {
  const n = new Map();
  for (const { competitions: [c] = [] } of schedule?.events || []) {
    const home = c?.competitors?.find((x) => x.homeAway === "home");
    const name = c?.venue?.fullName;
    if (name && !c.neutralSite && String(home?.team?.id ?? home?.id) === String(id)) n.set(name, (n.get(name) || 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

/* Only a team in one of the tables has a page. That also means no address
   somebody makes up is ever passed on to ESPN. */
export async function getTeam(sport, id, show) {
  const groups = await TABLES[sport]();
  if (!groups?.length) return undefined;
  const key = sport === "football" ? id : `${sport}-${id}`;
  const places = groups.flatMap((g) => g.tables.map((t) => [g, t, t.rows.find((r) => r.id === key)])).filter(([, , r]) => r);
  if (!places.length) return null;
  const [, , row] = places[0];
  const base = PATH[sport] || `soccer/${places[0][0].name === "Premier League" ? "eng.1" : "uefa.champions"}`;
  const more = await cached(`team:${key}`, 6 * HOUR, () => queued(async () => {
    const [roster, venue] = await Promise.all([
      espn(`${base}/teams/${id}/roster`),
      cached(`ground:${key}`, 7 * 24 * HOUR, async () => ground(await espn(`${base}/teams/${id}/schedule`), id)),
    ]);
    if (!roster.athletes?.length) throw new Error("empty squad");
    return { roster, venue };
  }));
  // As a football club's coach ESPN still names people who left long ago.
  const coach = PATH[sport] && more?.roster.coach?.[0];
  const stars = sport === "nba" && more ? await teamStars(key, id, more.roster) : null;
  return {
    id: key, name: row.name, logo: row.logo,
    venue: more?.venue || "",
    coach: coach ? `${coach.firstName} ${coach.lastName}` : "",
    hidden: !show,
    standing: show ? places.map(([, t, r]) => ({ place: `${nth(r.rank)} in the ${t.name}`, line: r.line })) : [],
    stars: (stars || []).map((x) => star(x, show)),
    squad: squad(sport, more?.roster, show),
    // ESPN counts one competition at a time, not the whole season.
    counted: show && sport === "football" ? places[0][0].name : "",
  };
}

export function mountSports(app) {
  const wrap = (fn) => async (req, res) => {
    try { await fn(req, res, req.query.scores !== "0"); } catch (err) {
      console.error("[sports]", req.path, err);
      res.status(500).json({ error: "sports" });
    }
  };
  const send = (res, body) => { res.set("Cache-Control", "public, max-age=60"); res.json(body); };

  app.get("/api/sport/:sport", wrap(async (req, res, show) => {
    if (!SPORT_IDS.includes(req.params.sport)) return res.status(404).json({ error: "not found" });
    send(res, await getSport(req.params.sport, show));
  }));

  app.get("/api/team/:sport/:id", wrap(async (req, res, show) => {
    const { sport, id } = req.params;
    if (!TEAM_SPORTS.includes(sport) || !/^\d{1,8}$/.test(id)) return res.status(404).json({ error: "not found" });
    const team = await getTeam(sport, id, show);
    if (team === undefined) return res.status(503).json({ error: "no table" });
    if (!team) return res.status(404).json({ error: "not found" });
    send(res, team);
  }));
}

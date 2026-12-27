import { espnTry } from "./espn.js";
import { getNfl } from "./nfl.js";
import { getGolf } from "./golf.js";
import { icelandGames } from "./iceland.js";
import { dartsGames } from "./darts.js";
import { getGames as getNflScores } from "./nfl-is/data.js";
/* ============================================================
   board.js — every sport as one list of games.

     GET /api/board          the whole season, all sports
     GET /api/live           only the games around now (polled often)
     GET /api/score/:id      one game's result
     GET /api/table          the Premier League table

   SCORES ARE A CHOICE, AND THE SERVER MAKES IT TRUE.
   Until December 2026 this site never sent a score. Now it does,
   unless the visitor has "Hide scores" on: then the browser asks with
   ?scores=0 and withScores() below drops everything that gives a result
   away before it leaves the server. So a hidden score isn't merely
   out of sight, it was never sent. /api/score/:id is how one game is
   opened without opening the rest.

   FOOTBALL COMES FROM ESPN
   `scoreboard?dates=<year>` answers with a whole calendar year: kickoffs,
   scores, scorers and US channels in one call. Date RANGES answer 400
   (the same thing broke the NFL tab in September 2026), so: whole years
   for the season, single days for what is on now.
   ============================================================ */

const SITE = "https://site.api.espn.com/apis/site/v2/sports";
const TABLE = "https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings";
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/* ---------- cache: TTL, shared in-flight fetch, stale on error ----------
   An expired value is still served while its replacement is fetched, so no
   visitor waits for a season sweep. `fresh` is for what must not lag: a
   match being played. */
const store = new Map();
const FAIL_WAIT = 2 * MIN; // a refusal is remembered, or every visitor retries it

async function cached(key, ttl, load, { fresh = false } = {}) {
  const hit = store.get(key) || {};
  const now = Date.now();
  const usable = hit.value !== undefined;
  if (usable && now - hit.at < ttl) return hit.value;
  if (hit.pending) return usable && !fresh ? hit.value : hit.pending;
  if (hit.failedAt && now - hit.failedAt < FAIL_WAIT) return hit.value ?? null;
  const pending = load().then(
    (value) => { store.set(key, { at: Date.now(), value }); return value; },
    (err) => {
      console.error(`[board] ${key}: ${err.message}`);
      store.set(key, { at: hit.at, value: hit.value, failedAt: Date.now() });
      return hit.value ?? null;
    },
  );
  store.set(key, { ...hit, pending });
  return usable && !fresh ? hit.value : pending;
}

// For the sources that keep their own cache and answer null when they have
// nothing: a null must count as a failure here, not as an empty season.
const orThrow = (load) => async () => {
  const v = await load();
  if (!v) throw new Error("no data");
  return v;
};

async function espn(path) {
  const r = await espnTry(path.startsWith("http") ? path : `${SITE}/${path}`);
  if (!r.ok) throw new Error(r.note || `ESPN ${r.status}`);
  return r.data;
}

/* ---------- small shared pieces ---------- */
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

const US_NAMES = { "USA Net": "USA Network", "NFL Net": "NFL Network", Tele: "Telemundo" };
const SPANISH = new Set(["Tele", "Telemundo", "Universo", "UniMás", "TUDN", "Univision", "ESPN Deportes"]);

// Who shows it in the US. The Spanish-language simulcast is only named
// when it is the only one.
export function usTv(names) {
  const all = [...new Set(names || [])];
  const english = all.filter((n) => !SPANISH.has(n));
  return (english.length ? english : all).map((n) => US_NAMES[n] || n);
}
const broadcastNames = (comp) => (comp.broadcasts || []).flatMap((b) => b.names || []);

const OFF = /POSTPONED|CANCEL|ABANDONED|SUSPENDED/;
function stateOf(type = {}) {
  if (OFF.test(type.name || "")) return "off";
  return type.state === "in" ? "live" : type.state === "post" ? "post" : "pre";
}

/* ---------- football ---------- */
const LEAGUES = {
  pl: { slug: "eng.1" },
  cl: { slug: "uefa.champions" },
  fa: { slug: "eng.fa", cup: true },
  lc: { slug: "eng.league_cup", cup: true },
};

// A football season is named after the year it starts; July is the hinge.
export const footballSeason = (now = new Date()) =>
  (now.getUTCMonth() < 6 ? now.getUTCFullYear() - 1 : now.getUTCFullYear());

const ROUND = {
  "third-round": "Third round", "fourth-round": "Fourth round", "fifth-round": "Fifth round",
  "second-round": "Second round", "round-of-16": "Round of 16", "league-phase": "League phase",
  "knockout-round-playoffs": "Play-offs", quarterfinals: "Quarter-final",
  semifinals: "Semi-final", final: "Final",
};

const CLUB = { "C Palace": "Crystal Palace", "Man Utd": "Man United" };
const clubName = (t) => CLUB[t.shortDisplayName] || t.shortDisplayName || t.displayName;

export function footballGame(ev, comp) {
  const c = ev?.competitions?.[0];
  const side = (ha) => c?.competitors?.find((x) => x.homeAway === ha);
  const h = side("home"), a = side("away");
  if (!h?.team || !a?.team) return null;
  const type = c.status?.type || ev.status?.type || {};
  const state = stateOf(type);
  const played = state === "live" || state === "post";
  const team = (x) => ({
    id: String(x.team.id),
    name: clubName(x.team),
    logo: x.team.logo || null,
  });
  const pens = played && num(h.shootoutScore) != null && num(a.shootoutScore) != null
    ? { h: num(h.shootoutScore), a: num(a.shootoutScore) } : null;
  return {
    id: `f${ev.id}`,
    sport: "football",
    comp,
    start: c.date || ev.date,
    tbc: c.timeValid === false,
    state,
    clock: state !== "live" ? ""
      : type.name === "STATUS_HALFTIME" ? "HT" : c.status?.displayClock || type.shortDetail || "",
    home: team(h),
    away: team(a),
    round: ROUND[ev.season?.slug] || "",
    tv: usTv(broadcastNames(c)),
    score: played ? { h: num(h.score), a: num(a.score), pens, aet: /AET|PEN/.test(type.name || "") } : null,
    // A shoot-out kick is listed like a goal and isn't one. On an own goal
    // `team` is the side it counts for, which is the side we want.
    goals: played ? (c.details || [])
      .filter((d) => d.scoringPlay && !d.shootout)
      .map((d) => ({
        side: String(d.team?.id) === String(h.team.id) ? "h" : "a",
        name: d.athletesInvolved?.[0]?.displayName || "",
        min: d.clock?.displayValue || "",
        kind: d.ownGoal ? "own goal" : d.penaltyKick ? "pen" : "",
      })) : [],
  };
}

function footballPart(comp, dates, ttl, opts) {
  const { slug } = LEAGUES[comp];
  return cached(`${comp}:${dates}`, ttl, async () => {
    const data = await espn(`soccer/${slug}/scoreboard?dates=${dates}&limit=1000`);
    const season = footballSeason();
    return (data.events || [])
      .filter((ev) => Number(ev.season?.year) === season)
      .map((ev) => footballGame(ev, comp))
      .filter(Boolean);
  }, opts);
}

// ESPN files a game under its US Eastern date.
const EASTERN = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
export const espnDay = (ts) => EASTERN.format(new Date(ts)).replaceAll("-", "");

const LIVE_BEFORE = 10 * MIN;
const LIVE_AFTER = 4 * HOUR;
// On now by the clock, whatever the last copy we have says about it.
export const mayBeLive = (g, now = Date.now()) => {
  const t = Date.parse(g.start);
  return g.state !== "off" && now > t - LIVE_BEFORE && now < t + LIVE_AFTER;
};

async function footballSeasonGames() {
  const y = footballSeason();
  const lists = {};
  // One league after the other: four big answers at once is a burst.
  for (const comp of Object.keys(LEAGUES)) {
    lists[comp] = [
      ...(await footballPart(comp, y, HOUR) || []),
      ...(await footballPart(comp, y + 1, HOUR) || []),
    ];
  }
  // The cups start with dozens of clubs nobody here follows, so a cup game
  // is only listed when a Premier League club is in it.
  const clubs = new Set(lists.pl.flatMap((g) => [g.home.id, g.away.id]));
  return Object.entries(lists).flatMap(([comp, games]) =>
    (LEAGUES[comp].cup && clubs.size
      ? games.filter((g) => clubs.has(g.home.id) || clubs.has(g.away.id)) : games));
}

/* The hourly season with today's fresh copies laid over it. A day is only
   asked for while one of its games may be on, and a game that has already
   been seen to finish today doesn't keep the polling alive. */
async function withToday(season, load) {
  const now = Date.now();
  const fresh = new Map();
  const days = new Map();
  for (const g of season) {
    if (mayBeLive(g, now)) days.set(`${g.comp}:${espnDay(g.start)}`, [g.comp, espnDay(g.start)]);
  }
  for (const [comp, day] of days.values()) {
    const seen = store.get(`${comp}:${day}`)?.value;
    const on = !seen || seen.some((g) => mayBeLive(g, now) && g.state !== "post");
    for (const g of await load(comp, day, on ? 25 * 1000 : 10 * MIN, { fresh: on }) || []) fresh.set(g.id, g);
  }
  return season.map((g) => fresh.get(g.id) || g);
}
const footballGames = async () => withToday(await footballSeasonGames(), footballPart);

/* ---------- NBA ----------
   A season is about 1,300 games, so it is read a month at a time
   (`dates=202701`; ranges answer 400 here too) and only the weeks the
   page can show are kept. Local US stations mean nothing to a viewer
   abroad: a game is either on national TV or on League Pass. */
const DAY = 24 * HOUR;
export function nbaGame(ev) {
  const c = ev?.competitions?.[0];
  const side = (ha) => c?.competitors?.find((x) => x.homeAway === ha);
  const h = side("home"), a = side("away");
  if (!h?.team || !a?.team) return null;
  const type = c.status?.type || {};
  const state = stateOf(type);
  const played = state === "live" || state === "post";
  const team = (x) => ({ id: `nba-${x.team.id}`, name: x.team.shortDisplayName || x.team.displayName, logo: x.team.logo || null });
  const national = (c.broadcasts || []).filter((b) => b.market === "national").flatMap((b) => b.names || []);
  const abroad = c.notes?.map((n) => n.headline).find((n) => /^NBA (Paris|Manchester|London|Berlin) Game/.test(n || ""));
  return {
    id: `b${ev.id}`,
    sport: "nba",
    comp: "nba",
    start: c.date || ev.date,
    tbc: c.timeValid === false,
    state,
    clock: state !== "live" ? "" : type.name === "STATUS_HALFTIME" ? "HT" : type.shortDetail || "",
    home: team(h),
    away: team(a),
    round: abroad || "",
    // The page leads with these and folds the rest of a long night away.
    featured: national.length > 0 || Boolean(abroad),
    uk: abroad ? "Prime Video" : null,
    tv: national.length ? usTv(national) : ["League Pass"],
    score: played ? { h: num(h.score), a: num(a.score), pens: null } : null,
    goals: [],
  };
}

const nbaPart = (_, dates, ttl, opts) => cached(`nba:${dates}`, ttl, async () =>
  ((await espn(`basketball/nba/scoreboard?dates=${dates}&limit=1000`)).events || []).map(nbaGame).filter(Boolean), opts);

async function nbaGames() {
  const now = Date.now();
  const from = now - 16 * DAY, to = now + 30 * DAY;
  const months = [...new Set([from, now, to].map((t) => espnDay(t).slice(0, 6)))];
  const lists = [];
  for (const m of months) lists.push(await nbaPart("nba", m, HOUR));
  // An empty month is summer. No answer at all is a failure.
  if (lists.every((l) => !l)) throw new Error("no data");
  const season = lists.flatMap((l) => l || []).filter((g) => {
    const t = Date.parse(g.start);
    return t > from && t < to;
  });
  return withToday(season, nbaPart);
}

/* ---------- UFC ----------
   One row per event. ESPN dates an event by its first prelim; the bout
   dates are the start of each part of the card, and the last part is the
   one people mean by "the fight is at two". */
export function ufcEvent(ev) {
  const bouts = (ev.competitions || []).filter((c) => stateOf(c.status?.type) !== "off");
  if (!bouts.length) return null;
  const times = bouts.map((c) => Date.parse(c.date || ev.date));
  const first = Math.min(...times), main = Math.max(...times);
  const states = bouts.map((c) => stateOf(c.status?.type));
  const off = stateOf(ev.status?.type) === "off";
  const state = off ? "off" : states.every((s) => s === "post") ? "post"
    : states.every((s) => s === "pre") ? "pre" : "live";
  const card = bouts.filter((c, i) => times[i] === main).reverse();
  return {
    id: `u${ev.id}`,
    sport: "ufc",
    comp: "ufc",
    start: new Date(main).toISOString(),
    from: new Date(first).toISOString(),
    tbc: false,
    state,
    clock: "",
    title: ev.name || "UFC",
    round: "Main card",
    venue: bouts.at(-1).venue?.fullName || ev.venue?.fullName || "",
    tv: usTv(broadcastNames(bouts.at(-1))),
    score: null,
    goals: [],
    // Main event first. A draw or a no contest has no winner.
    fights: card.filter((c) => stateOf(c.status?.type) === "post").map((c) => {
      const name = (x) => x?.athlete?.displayName || "TBA";
      const won = c.competitors?.find((x) => x.winner);
      const other = c.competitors?.find((x) => x !== won);
      return won ? { won: name(won), lost: name(other) }
        : { drawn: (c.competitors || []).map(name) };
    }),
  };
}

async function ufcGames() {
  const y = new Date().getUTCFullYear();
  const now = Date.now();
  const year = (yr) => {
    const have = store.get(`ufc:${yr}`)?.value || [];
    const busy = have.some((g) => g.state !== "post" && g.state !== "off"
      && now > Date.parse(g.from) - LIVE_BEFORE && now < Date.parse(g.start) + 5 * HOUR);
    return cached(`ufc:${yr}`, busy ? MIN : 3 * HOUR, async () =>
      ((await espn(`mma/ufc/scoreboard?dates=${yr}&limit=1000`)).events || []).map(ufcEvent).filter(Boolean),
    { fresh: busy });
  };
  const lists = [await year(y), new Date().getUTCMonth() >= 9 ? await year(y + 1) : []];
  if (!lists[0]) throw new Error("no data");
  return lists.flatMap((l) => l || []);
}

/* ---------- NFL ----------
   The schedule and channels come from nfl.js, the scores from the /nfl
   section's data, which already keeps the current week fresh. */
export function nflGame(e, s) {
  const nick = (n) => String(n || "").split(" ").pop();
  const team = (name, logo) => (name ? { id: `nfl-${nick(name).toLowerCase()}`, name: nick(name), logo } : null);
  const raw = s?.state || e.state;
  const state = raw === "in" ? "live" : raw === "post" ? "post" : "pre";
  const known = s && s.home.score != null && s.away.score != null;
  return {
    id: `n${e.id}`,
    sport: "nfl",
    comp: "nfl",
    start: s?.date || e.date,
    tbc: e.tbc === true,
    state,
    clock: state === "live" ? s?.detail || "" : "",
    home: team(e.home, e.homeLogo),
    away: team(e.away, e.awayLogo),
    title: e.home ? "" : e.title,
    round: e.label,
    tv: usTv(e.tv),
    score: known && state !== "pre" ? { h: s.home.score, a: s.away.score, pens: null } : null,
    goals: [],
  };
}

async function nflGames() {
  const [season, live] = await Promise.all([
    cached("nfl", 10 * MIN, orThrow(getNfl)),
    cached("nfl-scores", 20 * 1000, orThrow(getNflScores)),
  ]);
  const byId = new Map((live?.games || []).map((g) => [g.id, g]));
  return (season?.events || []).map((e) => nflGame(e, byId.get(String(e.id))));
}

/* ---------- Formula 1 ---------- */
const SESSION = {
  FP1: "Practice 1", FP2: "Practice 2", FP3: "Practice 3",
  SS: "Sprint qualifying", SR: "Sprint", Qual: "Qualifying", Race: "Race",
};
const GP = ["Abu Dhabi", "Australian", "Austrian", "Azerbaijan", "Bahrain", "Barcelona-Catalunya",
  "Belgian", "British", "Canadian", "Chinese", "Dutch", "Hungarian", "Italian", "Japanese",
  "Las Vegas", "Mexico City", "Miami", "Monaco", "Portuguese", "Qatar", "São Paulo", "Saudi Arabian",
  "Singapore", "Spanish", "Turkish", "United States"];

// "Gulf Air Bahrain Grand Prix" → "Bahrain Grand Prix". ESPN puts the
// sponsor first; a race that isn't in the list keeps its full name.
export function gpName(name) {
  const at = GP.find((g) => name.includes(`${g} Grand Prix`));
  return at ? name.slice(name.lastIndexOf(`${at} Grand Prix`)) : name;
}

export function f1Sessions(ev) {
  return (ev.competitions || []).filter((c) => SESSION[c.type?.abbreviation]).map((c) => {
    const state = stateOf(c.status?.type);
    return {
      id: `r${c.id}`,
      sport: "f1",
      comp: "f1",
      start: c.date,
      tbc: c.timeValid === false,
      state,
      clock: "",
      title: gpName(ev.name || ""),
      round: SESSION[c.type.abbreviation],
      venue: ev.circuit?.fullName || "",
      tv: usTv(broadcastNames(c)),
      score: null,
      goals: [],
      podium: state === "post" ? (c.competitors || [])
        .filter((x) => x.order >= 1 && x.order <= 3)
        .sort((a, b) => a.order - b.order)
        .map((x) => x.athlete?.displayName).filter(Boolean) : [],
    };
  });
}

async function f1Games() {
  const y = new Date().getUTCFullYear();
  const now = Date.now();
  const year = (yr) => {
    const have = store.get(`f1:${yr}`)?.value || [];
    // A session is on, or has just been: its result arrives within minutes.
    const busy = have.some((g) => g.state !== "post" && mayBeLive(g, now));
    return cached(`f1:${yr}`, busy ? 2 * MIN : 6 * HOUR, async () =>
      ((await espn(`racing/f1/scoreboard?dates=${yr}`)).events || []).flatMap(f1Sessions));
  };
  // Next year's calendar only matters once this year's is nearly done.
  const lists = [await year(y), new Date().getUTCMonth() >= 9 ? await year(y + 1) : []];
  return lists.flatMap((l) => l || []);
}

/* ---------- golf ----------
   One row per round, not per golfer. The players you follow are listed
   under it with their tee times. */
const GOLF_PINNED = ["Rory McIlroy", "Scottie Scheffler"];
const GOLF_TOP_N = 10;

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const nameKey = (s) => {
  const p = norm(s).split(/\s+/).filter(Boolean);
  return p.length ? `${p[p.length - 1]}|${p[0][0]}` : "";
};
// OWGR says "Cameron Young", ESPN says "Cam Young".
export function samePlayer(a, b) {
  const x = norm(a), y = norm(b);
  return Boolean(x && y) && (x === y || x.includes(y) || y.includes(x) || nameKey(a) === nameKey(b));
}

export function golfRounds(golf) {
  if (!golf?.enabled || !golf.tournament) return [];
  const t = golf.tournament;
  const match = t.format === "match";
  const follow = [...GOLF_PINNED, ...(golf.rankings || []).slice(0, GOLF_TOP_N).map((r) => r.player)];
  const rounds = new Map();
  const add = (key, label, time, who, mine) => {
    if (!rounds.has(key)) rounds.set(key, { label, times: [], tees: [] });
    const r = rounds.get(key);
    r.times.push(Date.parse(time));
    if (who) r.tees.push({ time, who, mine });
  };
  if (match) {
    const side = (s) => s.players.join(" & ") || s.team;
    for (const m of golf.matches || []) {
      add(m.session, m.sessionName, m.teeTime, `${side(m.home)} v ${side(m.away)}`,
        [...m.home.players, ...m.away.players].some((p) => GOLF_PINNED.some((n) => samePlayer(p, n))));
    }
  } else {
    for (const x of golf.teeTimes || []) {
      const mine = GOLF_PINNED.some((n) => samePlayer(x.player, n));
      const listed = mine || follow.some((n) => samePlayer(x.player, n));
      add(x.round, `Round ${x.round}`, x.teeTime, listed ? x.player : null, mine);
    }
  }
  const now = Date.now();
  return [...rounds.entries()].map(([key, r]) => {
    const first = Math.min(...r.times), last = Math.max(...r.times);
    // The last group needs about five hours to get round.
    const state = now < first ? "pre" : now < last + 5 * HOUR ? "live" : "post";
    return {
      id: `g${t.id}-${key}`,
      sport: "golf",
      comp: "golf",
      start: new Date(first).toISOString(),
      tbc: false,
      state,
      clock: "",
      title: t.name,
      round: r.label,
      venue: t.course || "",
      tv: [],
      score: null,
      goals: [],
      tees: r.tees.sort((a, b) => Date.parse(a.time) - Date.parse(b.time)),
      // Rounds 3 and 4 go out in order of score, so a late time is a result.
      teesTell: !match && Number(key) >= 3,
    };
  });
}

/* ---------- everything ---------- */
async function part(name, load, failed) {
  try { return await load(); } catch (err) {
    console.error(`[board] ${name}: ${err.message}`);
    failed.push(name);
    return [];
  }
}

let building = null;
async function build() {
  const failed = [];
  const [football, nfl, f1, golf, nba, ufc] = await Promise.all([
    part("football", footballGames, failed),
    part("nfl", nflGames, failed),
    part("f1", f1Games, failed),
    part("golf", () => cached("golf", 5 * MIN, orThrow(getGolf)), failed),
    part("nba", nbaGames, failed),
    part("ufc", ufcGames, failed),
  ]);
  const games = [...football, ...icelandGames(), ...nfl, ...f1, ...golfRounds(golf), ...nba, ...ufc, ...dartsGames()]
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  // Each source swallows its own errors, so "empty" is how a failure looks.
  for (const [name, list] of Object.entries({ football, nfl, f1 })) {
    if (!list.length && !failed.includes(name)) failed.push(name);
  }
  // Tournaments without a published field have no rounds yet, only dates.
  const soon = (golf?.schedule || [])
    .filter((t) => Date.parse(t.start) > Date.now())
    .map((t) => ({ sport: "golf", title: t.name, start: t.start }));
  return { games, soon, failed };
}
// Visitors arriving together share one pass; every source has its own cache.
const getBoard = () => {
  building = building || build().finally(() => { building = null; });
  return building;
};

/* Everything that gives a result away is named here, in one place. A new
   field that does so must be added to it, and to its test. */
export function withScores(g, show) {
  if (show) return g;
  const { score, goals, podium, fights, tees, ...rest } = g;
  // Darts never has a result to hide.
  return { ...rest, hidden: g.sport !== "darts" && (g.state === "live" || g.state === "post"), ...(tees && !g.teesTell ? { tees } : {}) };
}

const wantsScores = (req) => req.query.scores !== "0";
const send = (res, body, maxAge) => {
  res.set("Cache-Control", `public, max-age=${maxAge}`);
  res.json(body);
};
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    console.error("[board]", req.path, err);
    res.status(500).json({ error: "board" });
  }
};

export const nearNow = (g, now = Date.now()) => {
  const t = Date.parse(g.start);
  return t > now - 12 * HOUR && t < now + 12 * HOUR;
};

async function getTable() {
  return cached("table", 10 * MIN, async () => {
    const entries = (await espn(TABLE)).children?.[0]?.standings?.entries || [];
    if (!entries.length) throw new Error("empty table");
    return entries.map((e) => {
      const stat = (n) => e.stats?.find((s) => s.name === n);
      return {
        id: String(e.team.id),
        name: clubName(e.team),
        logo: e.team.logos?.[0]?.href || null,
        rank: num(stat("rank")?.value),
        played: num(stat("gamesPlayed")?.value),
        gd: num(stat("pointDifferential")?.value),
        points: num(stat("points")?.value),
      };
    }).sort((a, b) => a.rank - b.rank);
  });
}

export function mountBoard(app) {
  // Fetch everything at boot, before the first visitor asks for it.
  setTimeout(() => getBoard().catch(() => {}), 200);

  app.get("/api/board", wrap(async (req, res) => {
    const b = await getBoard();
    const show = wantsScores(req);
    send(res, { ...b, games: b.games.map((g) => withScores(g, show)) }, 20);
  }));

  app.get("/api/live", wrap(async (req, res) => {
    const { games } = await getBoard();
    const show = wantsScores(req);
    send(res, { games: games.filter((g) => nearNow(g)).map((g) => withScores(g, show)) }, 10);
  }));

  app.get("/api/score/:id", wrap(async (req, res) => {
    const g = (await getBoard()).games.find((x) => x.id === req.params.id);
    if (!g) return res.status(404).json({ error: "not found" });
    send(res, g, 10);
  }));

  app.get("/api/table", wrap(async (req, res) => {
    send(res, { rows: await getTable() || [] }, 60);
  }));
}

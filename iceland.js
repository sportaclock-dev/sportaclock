/* ------------------------------------------------------------
   ICELAND — Besta deildin (formerly Úrvalsdeild karla), via
   TheSportsDB's free public API (key "3", no signup needed).
   football-data.org doesn't cover Iceland, ESPN's API lacks the
   league, and API-Football's free plan blocks current seasons.

   FREE-TIER QUIRK: every event-list endpoint silently caps at
   5 results, but rounds have 6 games (12 teams). Event IDs are
   assigned in sequential blocks per round, so the missing games
   are exactly the gaps in the ID sequence — and the single-event
   lookup endpoint is NOT capped. So: fetch each round, find ID
   gaps, fill them with individual lookups. ~50 small requests,
   done in a throttled BACKGROUND refresh so visitors never wait.

   Scores are kept here; board.js drops them for anyone hiding scores.
   ------------------------------------------------------------ */
// TheSportsDB's free test key. The old "3" was permanently disabled in
// 2026 (every call 403s); "123" is its replacement.
const TSDB = "https://www.thesportsdb.com/api/v1/json/123";
// "Icelandic Úrvalsdeild karla" (Besta deildin) — ID confirmed against
// TheSportsDB. If it ever stops returning fixtures, the refresh falls
// back to re-resolving the ID dynamically from their Iceland league list.
const TSDB_ICELAND_ID = "4642";
const ICELAND_REFRESH_MS = 30 * 60 * 1000; // full rebuild every 30 min
const TSDB_DELAY_MS = 700; // stay well under free-tier rate limits
let isLeagueId = TSDB_ICELAND_ID;
const isCacheHolder = { time: 0, data: null };
let isRefreshInFlight = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// TheSportsDB status strings → the football-data.org-style codes the
// frontend understands. Unknown/blank statuses map to null, which makes
// the frontend fall back to its own kickoff-time logic — safe default.
function tsdbStatus(ev) {
  if ((ev.strPostponed || "").toLowerCase() === "yes") return "TIMED";
  const s = (ev.strStatus || "").trim().toUpperCase();
  if (!s) return null;
  if (["MATCH FINISHED", "FT", "AET", "PEN"].includes(s)) return "FINISHED";
  if (["NOT STARTED", "NS", "TIME TO BE DEFINED", "TBD"].includes(s)) return "TIMED";
  if (["1H", "2H", "ET", "LIVE", "IN PROGRESS"].includes(s)) return "IN_PLAY";
  if (["HT", "BREAK TIME", "SUSPENDED", "INTERRUPTED"].includes(s)) return "PAUSED";
  return null;
}

// Kickoff in UTC ISO form. strTimestamp is UTC but lacks the Z suffix.
function tsdbKickoff(ev) {
  if (ev.strTimestamp) {
    return /[zZ]|[+-]\d\d:?\d\d$/.test(ev.strTimestamp)
      ? ev.strTimestamp
      : `${ev.strTimestamp}Z`;
  }
  return `${ev.dateEvent}T${ev.strTime || "00:00:00"}Z`;
}

function tsdbEventToMatch(ev) {
  return {
    utcDate: tsdbKickoff(ev),
    status: tsdbStatus(ev),
    home: ev.strHomeTeam || null,
    away: ev.strAwayTeam || null,
    homeCrest: ev.strHomeTeamBadge || null,
    awayCrest: ev.strAwayTeamBadge || null,
    matchday: ev.intRound ? Number(ev.intRound) || null : null,
    homeScore: ev.intHomeScore ?? null,
    awayScore: ev.intAwayScore ?? null,
    id: String(ev.idEvent),
  };
}

/* The critical distinction. tsdbEvents throws on a bad response, and the
   round sweep used to swallow that with a bare catch — so a rate-limited
   request looked exactly like a round with no games in it. */
async function tsdbTry(pathAndQuery) {
  try {
    return { ok: true, events: await tsdbEvents(pathAndQuery) };
  } catch (e) {
    return { ok: false, events: [], error: e.message };
  }
}

async function tsdbEvents(pathAndQuery) {
  const r = await fetch(`${TSDB}/${pathAndQuery}`);
  if (!r.ok) throw new Error(`TheSportsDB responded ${r.status}`);
  const raw = await r.json();
  return raw.events || [];
}

async function resolveIcelandLeagueId() {
  if (isLeagueId) return isLeagueId;
  const r = await fetch(`${TSDB}/search_all_leagues.php?c=Iceland&s=Soccer`);
  if (!r.ok) throw new Error(`TheSportsDB league lookup responded ${r.status}`);
  const raw = await r.json();
  // Yes, the key really is spelled "countrys" in their API.
  const leagues = raw.countrys || raw.countries || [];
  const match = leagues.find((l) => {
    const name = l.strLeague || "";
    return /besta|rvalsdeild/i.test(name) && !/women|kvenna|2\.|second/i.test(name);
  });
  if (!match) {
    throw new Error("Could not find Besta deildin in TheSportsDB's Iceland list");
  }
  isLeagueId = match.idLeague;
  return isLeagueId;
}

async function fetchIcelandSeason(leagueId, year) {
  const byId = new Map(); // idEvent (string) → raw event
  const log = (m) => console.log(`[iceland] ${m}`);
  const inSeason = (ev) =>
    ev.strSeason === String(year) || String(ev.dateEvent || "").slice(0, 4) === String(year);

  /* Pass 0: the cheap, high-value calls FIRST. Two requests buy the next 15
     and last 15 fixtures — which is exactly what the Coming up tab needs.
     Running these before the round sweep means that if the free tier starts
     throttling partway through, we've already banked the upcoming games. */
  for (const q of [
    `eventsnextleague.php?id=${leagueId}`,
    `eventspastleague.php?id=${leagueId}`,
  ]) {
    const r = await tsdbTry(q);
    if (!r.ok) log(`${q.split(".php")[0]} failed: ${r.error}`);
    r.events.forEach((ev) => { if (inSeason(ev)) byId.set(ev.idEvent, ev); });
    await sleep(TSDB_DELAY_MS);
  }
  log(`near-term pass: ${byId.size} fixtures`);

  /* Pass 1: rounds, for full-season coverage. Each returns at most 5 of its
     6 games (free-tier cap).

     A FAILED request is not an empty round. Treating them alike is what froze
     this league on matchday 3: once TheSportsDB began throttling, three
     throttled calls in a row looked like three empty rounds and the sweep
     gave up — and because rounds 1-3 were the whole season back in April,
     nothing looked wrong until the season moved on. */
  let emptyStreak = 0, failures = 0, retried = 0;
  for (let round = 1; round <= 40 && emptyStreak < 6; round++) {
    const r = await tsdbTry(`eventsround.php?id=${leagueId}&r=${round}&s=${year}`);

    if (!r.ok) {
      failures++;
      if (failures > 10) { log(`round sweep abandoned after ${failures} failures`); break; }
      await sleep(TSDB_DELAY_MS * 4); // back off and try this same round again
      if (retried++ < 20) round--;    // bounded, so a dead API can't spin
      continue;
    }

    if (!r.events.length) emptyStreak++;
    else { emptyStreak = 0; r.events.forEach((ev) => byId.set(ev.idEvent, ev)); }
    await sleep(TSDB_DELAY_MS);
  }
  log(`after round sweep: ${byId.size} fixtures (${failures} failed requests)`);

  /* Pass 2: gap-fill. IDs come in sequential per-round blocks, so any missing
     ID between min and max is a game the 5-cap hid from us. The single-event
     lookup endpoint is not capped. */
  const ids = [...byId.keys()].map(Number).filter(Number.isFinite);
  if (ids.length) {
    const min = Math.min(...ids), max = Math.max(...ids);
    const missing = [];
    for (let id = min + 1; id < max; id++) {
      if (!byId.has(String(id))) missing.push(id);
    }
    // If IDs aren't actually contiguous (e.g. after a re-import), the gap
    // list explodes — skip the hack rather than hammer their API.
    if (missing.length && missing.length <= 60) {
      let filled = 0;
      for (const id of missing) {
        const r = await tsdbTry(`lookupevent.php?id=${id}`);
        const ev = r.events[0];
        if (ev && ev.idLeague === String(leagueId) && ev.strSeason === String(year)) {
          byId.set(ev.idEvent, ev);
          filled++;
        }
        await sleep(TSDB_DELAY_MS);
      }
      log(`gap-fill: recovered ${filled} of ${missing.length} missing ids`);
    } else if (missing.length) {
      log(`gap-fill skipped: ${missing.length} ids missing, too many to be real`);
    }
  }

  const out = [...byId.values()]
    .filter((ev) => !/cancel/i.test(ev.strStatus || ""))
    .map(tsdbEventToMatch)
    .filter((m) => m.home && m.away);

  const ahead = out.filter((m) => new Date(m.utcDate).getTime() > Date.now()).length;
  log(`season ${year}: ${out.length} fixtures, ${ahead} still to come`);
  return out;
}

async function refreshIceland() {
  if (isRefreshInFlight) return;
  isRefreshInFlight = true;
  try {
    const leagueId = await resolveIcelandLeagueId();
    const y = new Date().getFullYear();
    let matches = await fetchIcelandSeason(leagueId, y);
    if (!matches.length) matches = await fetchIcelandSeason(leagueId, y - 1);
    if (!matches.length && leagueId === TSDB_ICELAND_ID) {
      // Hardcoded ID came up empty — re-resolve from the league list once.
      isLeagueId = null;
      const resolved = await resolveIcelandLeagueId();
      if (resolved !== TSDB_ICELAND_ID) {
        matches = await fetchIcelandSeason(resolved, y);
        if (!matches.length) matches = await fetchIcelandSeason(resolved, y - 1);
      }
    }
    if (matches.length) {
      isCacheHolder.time = Date.now();
      isCacheHolder.data = { enabled: true, matches };
      console.log(`[iceland] refreshed: ${matches.length} matches`);
    } else {
      console.error("[iceland] refresh found no fixtures; keeping previous data");
    }
  } catch (err) {
    console.error(`[iceland] refresh failed: ${err.message}`);
  } finally {
    isRefreshInFlight = false;
  }
}

// Build the schedule shortly after boot, then keep it fresh. Called from
// server.js, so importing this file (a test does) starts nothing.
export function startIceland() {
  setTimeout(refreshIceland, 2000);
  setInterval(refreshIceland, ICELAND_REFRESH_MS);
}

/* The shape board.js uses. A blank status falls back to the clock, since
   TheSportsDB often leaves it empty. */
export function icelandGame(m, now = Date.now()) {
  const t = Date.parse(m.utcDate);
  const state = m.status === "FINISHED" ? "post"
    : m.status === "IN_PLAY" || m.status === "PAUSED" ? "live"
    : m.status === "TIMED" ? "pre"
    : now > t + 135 * 60000 ? "post" : now > t ? "live" : "pre";
  const n = (v) => (v == null || v === "" ? null : Number(v));
  const h = n(m.homeScore), a = n(m.awayScore);
  const team = (name, logo) => ({ id: `is-${name}`, name, logo });
  return {
    id: `i${m.id}`,
    sport: "football",
    comp: "is",
    start: m.utcDate,
    tbc: false,
    state,
    clock: "",
    home: team(m.home, m.homeCrest),
    away: team(m.away, m.awayCrest),
    round: m.matchday ? `Round ${m.matchday}` : "",
    tv: [],
    score: state !== "pre" && h != null && a != null ? { h, a, pens: null } : null,
    goals: [],
  };
}

export const icelandGames = () => (isCacheHolder.data?.matches || []).map((m) => icelandGame(m));

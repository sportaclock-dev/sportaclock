/* ============================================================
   What goes on which day, and what counts as yours.
   Plain functions, so the tests need no browser.
   ============================================================ */
import { SPORTS } from "./routes.js";

export const HOUR = 3600000;
export const DAY = 24 * HOUR;

export { SPORTS } from "./routes.js";

/* The owner's teams, by the ids board.js sends. */
export const MINE = {
  teams: ["364", "nfl-21"], // Liverpool, Philadelphia Eagles
  f1: ["Race", "Qualifying", "Sprint", "Sprint qualifying"],
};

export const COMPS = [
  ["pl", "Premier League"], ["cl", "Champions League"], ["fa", "FA Cup"], ["lc", "League Cup"],
  ["is", "Besta deildin"], ["nfl", "NFL"], ["nba", "NBA"], ["ufc", "UFC"], ["darts", "Darts"], ["f1", "Formula 1"], ["golf", "Golf"],
];
export const COMP_NAME = Object.fromEntries(COMPS);

const pad = (n) => String(n).padStart(2, "0");
export const localKey = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/* A game at 01:20 belongs to the evening before: that is the night you
   stay up for it. So the day turns over at six in the morning.
   A game with no kickoff time yet is stored as midnight US Eastern; only
   its date means anything, and that is the American one. */
const NIGHT = 6 * HOUR;
export const dayOf = (g) => {
  const t = Date.parse(g.start);
  return g.tbc ? new Date(t - 5 * HOUR).toISOString().slice(0, 10) : localKey(t - NIGHT);
};
export const today = (now) => localKey(now - NIGHT);

// Noon, so adding days can't land on the wrong side of a clock change.
const noon = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (key, n) => { const d = noon(key); d.setDate(d.getDate() + n); return localKey(d); };
export const daysBetween = (a, b) => Math.round((noon(b) - noon(a)) / DAY);

const fmt = (key, opts) => noon(key).toLocaleDateString("en-GB", opts);
export const dayName = (key, base) => {
  const n = daysBetween(base, key);
  return n === 0 ? "Today" : n === -1 ? "Yesterday" : n === 1 ? "Tomorrow" : fmt(key, { weekday: "short" });
};
export const dayNumber = (key) => noon(key).getDate();
export const longDay = (key) => fmt(key, { weekday: "long", day: "numeric", month: "long" });
export const shortDate = (key) => fmt(key, { weekday: "short", day: "numeric", month: "short" });

export const timeOf = (g) => (g.tbc ? "TBC"
  : new Date(g.start).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
// "Mon" beside a 01:20 kickoff listed under Sunday, otherwise nothing.
export const nightOf = (g) => {
  if (g.tbc) return "";
  const key = localKey(Date.parse(g.start));
  return key === dayOf(g) ? "" : fmt(key, { weekday: "short" });
};

/* Fifteen NBA games in a night would bury everything else, so a long night
   leads with the ones on national TV (and yours) and folds the rest. */
const FOLD_OVER = 4;
export function fold(list) {
  if (list.length <= FOLD_OVER || list[0].comp !== "nba") return list;
  return list.filter((g) => g.featured || isMine(g));
}

export const isMyTeam = (team) => Boolean(team) && MINE.teams.includes(team.id);
export const isMine = (g) =>
  isMyTeam(g.home) || isMyTeam(g.away)
  || (g.sport === "f1" && MINE.f1.includes(g.round))
  || (g.sport === "golf" && (g.tees || []).some((t) => t.mine));

export const nameOf = (g) => (g.home && g.away ? `${g.home.name} v ${g.away.name}` : g.title);
const ahead = (g, now) => g.state === "pre" && Date.parse(g.start) > now;

/* The countdown at the top: your game if one is on, else your next one,
   else the next of anyone's. A game without a kickoff time can't be
   counted down to. */
export function headline(games, now) {
  return games.find((g) => g.state === "live" && isMine(g))
    || games.find((g) => ahead(g, now) && !g.tbc && isMine(g))
    || games.find((g) => ahead(g, now) && !g.tbc) || null;
}

export const myNext = (games, now, not, count = 6) =>
  games.filter((g) => ahead(g, now) && isMine(g) && g.id !== not?.id).slice(0, count);

/* A sport with nothing on for ten days waits under
   "Back soon", if we know when it returns. */
export function sportsInSeason(games, now) {
  return Object.keys(SPORTS).filter((s) => games.some((g) => {
    const t = Date.parse(g.start);
    return g.sport === s && g.state !== "off" && t > now - 3 * DAY && t < now + 10 * DAY;
  }));
}
export function backSoon(games, soon, now) {
  const on = sportsInSeason(games, now);
  return Object.keys(SPORTS).filter((s) => !on.includes(s)).flatMap((s) => {
    const next = [...games.filter((g) => g.sport === s && ahead(g, now)),
      ...soon.filter((x) => x.sport === s && Date.parse(x.start) > now)]
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
    if (!next) return [];
    const key = localKey(Date.parse(next.start));
    return [{ sport: s, title: nameOf(next), key, inDays: daysBetween(localKey(now), key) }];
  }).sort((a, b) => a.inDays - b.inDays);
}

/* ---------- for the sport and team pages ---------- */
// Practice belongs on the day it is on, not in a list of what's coming, and
// only what gives points is a result.
export const played = (games) => games.filter((g) => g.state === "post" && (g.sport !== "f1" || /^(Race|Sprint)$/.test(g.round)))
  .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
export const coming = (games) => games.filter((g) => g.state === "pre" && (g.sport !== "f1" || MINE.f1.includes(g.round)));
export const onNow = (games) => games.filter((g) => g.state === "live");

export function byDay(games) {
  const days = [];
  for (const g of games) {
    const key = dayOf(g);
    if (days.at(-1)?.key !== key) days.push({ key, games: [] });
    days.at(-1).games.push(g);
  }
  return days;
}

export const gamesOf = (games, id) => games.filter((g) => g.home?.id === id || g.away?.id === id);

// The last five, oldest first. A shoot-out counts as won or lost.
export function form(games, id) {
  return played(gamesOf(games, id)).filter((g) => g.score).slice(0, 5).reverse().map((g) => {
    const s = g.score;
    const diff = (s.h - s.a || (s.pens ? s.pens.h - s.pens.a : 0)) * (g.home.id === id ? 1 : -1);
    return { id: g.id, how: diff > 0 ? "W" : diff < 0 ? "L" : "D", what: `${g.home.name} ${s.h}–${s.a} ${g.away.name}` };
  });
}

// Darts sessions and days gathered into tournaments.
export function tournaments(games, now) {
  const all = new Map();
  for (const g of games) {
    const t = all.get(g.title) || { title: g.title, venue: g.venue, uk: g.uk, from: dayOf(g) };
    all.set(g.title, { ...t, to: dayOf(g), over: g.state === "post" });
  }
  // darts.js only holds what was left when it was typed in, so for one that is
  // under way its first day here is not the day it began.
  return [...all.values()].filter((t) => !t.over)
    .map((t) => ({ ...t, when: t.from <= today(now) ? `Until ${dateSpan(t.to, t.to)}` : dateSpan(t.from, t.to) }));
}
export const dateSpan = (from, to) => {
  const [a, b] = [noon(from), noon(to)];
  const month = (d) => d.toLocaleDateString("en-GB", { month: "short" });
  if (from === to) return `${a.getDate()} ${month(a)}`;
  return month(a) === month(b) ? `${a.getDate()}–${b.getDate()} ${month(b)}` : `${a.getDate()} ${month(a)} – ${b.getDate()} ${month(b)}`;
};

export const near = (g, now) => {
  const t = Date.parse(g.start);
  return g.state === "live" || (g.state === "pre" && now > t - 5 * 60000 && now < t + 4 * HOUR);
};

export function countdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, min: Math.floor(s / 60) % 60, sec: s % 60 };
}

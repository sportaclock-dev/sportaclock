/* ============================================================
   darts.js — the big PDC tournaments, typed in by hand.

   There is no free darts feed worth the name: ESPN has none, and
   TheSportsDB lists a World Championship day at midnight with no players
   and no result (checked December 2026). So this is a calendar, without
   results, and the page links to the PDC for those.

   TO UPDATE, a few times a year:
   - SESSIONS holds sessions with a known start time (UK time as an ISO
     time; mind BST from late March to late October).
   - DAYS holds tournaments with only dates. Every day is listed with the
     time as TBC. When the times are out, move it to SESSIONS.
   Dates for 2027: pdc.tv, "2027 PDC calendar", 25 September 2026.
   The UK Open isn't in that announcement, so it is missing here.

   UK channels: Sky has the World Championship to 2030, the Premier League,
   World Cup, Matchplay, Grand Prix and Grand Slam. The others have been on
   ITV4, which isn't confirmed for 2027, so they carry no channel yet.
   ============================================================ */
const HOUR = 3600000;
const SESSION_HOURS = 4;

const WORLDS = { title: "World Championship", venue: "Alexandra Palace", uk: "Sky Sports Darts", tv: ["ESPN+"] };
const SESSIONS = [
  { ...WORLDS, start: "2026-12-27T12:30:00Z", round: "Third round",
    card: ["Gawlas v Wattimena", "Dekker v Doets", "Rydz v Cross"] },
  { ...WORLDS, start: "2026-12-27T19:00:00Z", round: "Third round",
    card: ["Schindler v Ratajski", "Greaves v Drayton", "Littler v Williams"] },
  { ...WORLDS, start: "2026-12-28T12:30:00Z", round: "Third round",
    card: ["Soutar v Springer", "Self v Gilding", "Hood v Anderson"] },
  { ...WORLDS, start: "2026-12-28T19:00:00Z", round: "Third round",
    card: ["R. Smith v Zonneveld", "Humphries v Edhouse", "van Veen v Gurney"] },
  { ...WORLDS, start: "2026-12-29T12:30:00Z", round: "Third round",
    card: ["Crabtree v Leung", "Hopp v Chisnall", "Bunting v van Barneveld"] },
  { ...WORLDS, start: "2026-12-29T19:00:00Z", round: "Third and fourth round", card: ["van Gerwen v Joyce"] },
  { ...WORLDS, start: "2026-12-30T12:30:00Z", round: "Fourth round" },
  { ...WORLDS, start: "2026-12-30T19:00:00Z", round: "Fourth round" },
  { ...WORLDS, start: "2027-01-01T12:30:00Z", round: "Quarter-finals" },
  { ...WORLDS, start: "2027-01-01T19:00:00Z", round: "Quarter-finals" },
  { ...WORLDS, start: "2027-01-02T19:30:00Z", round: "Semi-finals" },
  { ...WORLDS, start: "2027-01-03T20:00:00Z", round: "Final" },
];

const SKY = "Sky Sports";
const DAYS = [
  { title: "World Masters", venue: "Milton Keynes", from: "2027-01-27", days: 5 },
  // Seventeen Thursdays, from Glasgow to the final at The O2 on 27 May.
  { title: "Premier League Darts", venue: "", from: "2027-02-04", days: 17, every: 7, unit: "Night", last: "Finals night", uk: SKY },
  { title: "World Cup of Darts", venue: "Frankfurt", from: "2027-06-10", days: 4, uk: SKY },
  { title: "European Open", venue: "Salzburg", from: "2027-06-18", days: 3 },
  { title: "World Matchplay", venue: "Winter Gardens, Blackpool", from: "2027-07-17", days: 9, uk: SKY },
  { title: "World Grand Prix", venue: "Leicester", from: "2027-09-27", days: 7, uk: SKY },
  { title: "European Championship", venue: "Dortmund", from: "2027-10-26", days: 6 },
  { title: "Grand Slam of Darts", venue: "Wolverhampton", from: "2027-11-06", days: 9, uk: SKY },
  { title: "Players Championship Finals", venue: "Minehead", from: "2027-11-26", days: 3 },
];

// A day without a time is stored the way ESPN stores one: midnight US
// Eastern. The page then shows the date and "TBC".
const dated = DAYS.flatMap((t) => Array.from({ length: t.days }, (_, i) => ({
  title: t.title,
  venue: t.venue,
  uk: t.uk,
  tv: [],
  tbc: true,
  start: new Date(Date.parse(`${t.from}T05:00:00Z`) + i * (t.every || 1) * 24 * HOUR).toISOString(),
  round: i === t.days - 1 && t.last ? t.last : `${t.unit || "Day"} ${i + 1}`,
})));

export function dartsGames(now = Date.now()) {
  return [...SESSIONS, ...dated].map((s) => {
    const from = Date.parse(s.start);
    // No feed says when a session ends, so the clock decides. A day with no
    // time never claims to be live.
    const state = s.tbc
      ? (now < from + 24 * HOUR ? "pre" : "post")
      : now < from ? "pre" : now < from + SESSION_HOURS * HOUR ? "live" : "post";
    return {
      id: `d${s.start.slice(0, 13).replace(/\D/g, "")}`,
      sport: "darts",
      comp: "darts",
      start: s.start,
      tbc: Boolean(s.tbc),
      state,
      clock: "",
      title: s.title,
      round: s.round,
      venue: s.venue,
      uk: s.uk || null,
      tv: s.tv,
      card: s.card || [],
      score: null,
      goals: [],
    };
  });
}

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  espnDay, f1Sessions, footballGame, footballSeason, golfRounds, gpName, nbaGame, nflGame, ufcEvent, usTv, withScores,
} from "../board.js";
import { nflEvent } from "../nfl.js";
import { icelandGame } from "../iceland.js";
import { dartsGames } from "../darts.js";

const side = (homeAway, id, name, score, extra = {}) =>
  ({ homeAway, score, team: { id, shortDisplayName: name, logo: `https://x/${id}.png` }, ...extra });
const match = (type, details = [], extra = {}) => ({
  id: "1", date: "2026-10-28T20:00Z", season: { year: 2026, slug: "fourth-round" },
  competitions: [{
    date: "2026-10-28T20:00Z", timeValid: true, status: { displayClock: "38'", type },
    broadcasts: [{ names: ["USA Net", "Tele"] }], details,
    competitors: [side("home", "364", "Liverpool", "1", extra.h), side("away", "363", "Chelsea", "1", extra.a)],
  }],
});
const goal = (team, name, min, more = {}) =>
  ({ scoringPlay: true, team: { id: team }, clock: { displayValue: min }, athletesInvolved: [{ displayName: name }], ...more });

test("a shoot-out is a result of its own, and its kicks are not goals", () => {
  const g = footballGame(match({ name: "STATUS_FINAL_PEN", state: "post" }, [
    goal("363", "Palmer", "40'", { penaltyKick: true }),
    goal("364", "Isak", "43'"),
    goal("364", "Isak", "91'", { shootout: true }),
  ], { h: { shootoutScore: 6 }, a: { shootoutScore: 5 } }), "lc");
  assert.deepEqual(g.score, { h: 1, a: 1, pens: { h: 6, a: 5 }, aet: true });
  assert.deepEqual(g.goals.map((x) => [x.side, x.name, x.kind]), [["a", "Palmer", "pen"], ["h", "Isak", ""]]);
  assert.equal(g.round, "Fourth round");
});

test("a match that hasn't started has no score, though ESPN says 0-0", () => {
  const g = footballGame(match({ name: "STATUS_SCHEDULED", state: "pre" }), "pl");
  assert.equal(g.state, "pre");
  assert.equal(g.score, null);
  assert.equal(g.clock, "");
});

test("live shows the match clock, half-time and postponed are their own", () => {
  assert.equal(footballGame(match({ name: "STATUS_FIRST_HALF", state: "in" }), "pl").clock, "38'");
  assert.equal(footballGame(match({ name: "STATUS_HALFTIME", state: "in" }), "pl").clock, "HT");
  const off = footballGame(match({ name: "STATUS_POSTPONED", state: "post" }), "pl");
  assert.equal(off.state, "off");
  assert.equal(off.score, null);
});

test("with scores hidden, nothing that tells the result is sent", () => {
  const g = footballGame(match({ name: "STATUS_FINAL_PEN", state: "post" }, [goal("364", "Isak", "43'")],
    { h: { shootoutScore: 6, winner: true }, a: { shootoutScore: 5 } }), "lc");
  const out = withScores(g, false);
  assert.equal(out.hidden, true);
  assert.deepEqual(Object.keys(out).sort(),
    ["away", "clock", "comp", "hidden", "home", "id", "round", "sport", "start", "state", "tbc", "tv"]);
  assert.doesNotMatch(JSON.stringify(out), /Isak|score|pens|winner|aet/i);
  const race = { id: "r1", sport: "f1", state: "post", podium: ["Max Verstappen"], score: null, goals: [] };
  assert.doesNotMatch(JSON.stringify(withScores(race, false)), /Verstappen/);
  assert.equal(withScores(g, true), g);
});

test("weekend tee times are hidden with the scores, Thursday's are not", () => {
  const golf = {
    enabled: true, tournament: { id: "9", name: "The Open", format: "stroke", course: "Royal Portrush" },
    rankings: [{ rank: 3, player: "Cameron Young" }],
    teeTimes: [
      { player: "Rory McIlroy", round: 1, teeTime: "2027-07-15T08:00Z" },
      { player: "Cam Young", round: 1, teeTime: "2027-07-15T07:00Z" },
      { player: "Someone Else", round: 1, teeTime: "2027-07-15T06:00Z" },
      { player: "Rory McIlroy", round: 3, teeTime: "2027-07-17T14:00Z" },
    ],
  };
  const [r1, r3] = golfRounds(golf);
  assert.equal(r1.start, "2027-07-15T06:00:00.000Z"); // the first group out, whoever it is
  assert.deepEqual(r1.tees.map((t) => [t.who, t.mine]), [["Cam Young", false], ["Rory McIlroy", true]]);
  assert.equal(withScores(r1, false).tees.length, 2);
  assert.equal("tees" in withScores(r3, false), false);
  assert.equal(withScores(r3, true).tees.length, 1);
  assert.deepEqual(golfRounds(null), []);
});

test("US channels: English ones by their full name", () => {
  assert.deepEqual(usTv(["USA Net", "Tele"]), ["USA Network"]);
  assert.deepEqual(usTv(["Tele"]), ["Telemundo"]);
  assert.deepEqual(usTv(undefined), []);
});

test("NFL: nicknames, ESPN's team id, and a score only once it's played", () => {
  const side = (homeAway, id, displayName, score) => ({ homeAway, score, team: { id, displayName } });
  const ev = (state, name = "") => ({ id: "7", date: "2026-12-25T01:15Z", name: "x", season: { type: 2 }, week: { number: 16 },
    status: { type: { state, name, shortDetail: "3:24 - 3rd" } },
    competitions: [{ broadcasts: [{ names: ["Prime Video"] }],
      competitors: [side("home", "21", "Philadelphia Eagles", "13"), side("away", "25", "San Francisco 49ers", "17")] }] });
  const g = nflGame(nflEvent(ev("post")));
  assert.deepEqual([g.home.id, g.home.name, g.away.name, g.round], ["nfl-21", "Eagles", "49ers", "Week 16"]);
  assert.deepEqual(g.score, { h: 13, a: 17, pens: null });
  assert.equal(nflGame(nflEvent(ev("pre"))).score, null);
  assert.deepEqual([nflGame(nflEvent(ev("in"))).state, nflGame(nflEvent(ev("in"))).clock], ["live", "3:24 - 3rd"]);
  assert.equal(nflGame(nflEvent(ev("post", "STATUS_POSTPONED"))).state, "off");
  assert.equal(nflGame({ id: "8", home: null, away: null, title: "Wild Card", state: "pre" }).title, "Wild Card");
});

test("F1: sponsors dropped, podium only when it's over", () => {
  assert.equal(gpName("Gulf Air Bahrain Grand Prix"), "Bahrain Grand Prix");
  assert.equal(gpName("Gulf Air Bahrain Grand Prix in Malaysia"), "Bahrain Grand Prix in Malaysia");
  assert.equal(gpName("Something New Grand Prix"), "Something New Grand Prix");
  const ev = (state) => ({ name: "STC Saudi Arabian Grand Prix", competitions: [{ id: "5", date: "2027-03-21T18:00Z",
    type: { abbreviation: "Race" }, status: { type: { state } },
    competitors: [{ order: 2, athlete: { displayName: "B" } }, { order: 1, athlete: { displayName: "A" } }] }] });
  assert.deepEqual(f1Sessions(ev("post"))[0].podium, ["A", "B"]);
  assert.deepEqual(f1Sessions(ev("pre"))[0].podium, []);
});

test("seasons turn in July, and ESPN's day is the American one", () => {
  assert.equal(footballSeason(new Date("2027-05-30T12:00Z")), 2026);
  assert.equal(footballSeason(new Date("2027-08-01T12:00Z")), 2027);
  assert.equal(espnDay("2026-12-27T01:00Z"), "20261226");
  assert.equal(espnDay("2026-12-27T14:00Z"), "20261227");
});

test("Besta deildin: a blank status follows the clock", () => {
  const m = { id: "3", utcDate: "2026-05-01T19:15:00Z", status: null, home: "KR", away: "FH", homeScore: "2", awayScore: "0" };
  assert.equal(icelandGame(m, Date.parse("2026-05-01T18:00Z")).state, "pre");
  assert.equal(icelandGame(m, Date.parse("2026-05-01T18:00Z")).score, null);
  assert.deepEqual(icelandGame(m, Date.parse("2026-05-02T12:00Z")).score, { h: 2, a: 0, pens: null });
});

const nba = (broadcasts, more = {}) => ({ id: "9", date: "2026-12-28T02:00Z", competitions: [{
  date: "2026-12-28T02:00Z", broadcasts, status: { type: { state: "pre", name: "STATUS_SCHEDULED" } }, ...more,
  competitors: [{ homeAway: "home", score: "0", team: { id: "13", shortDisplayName: "Lakers" } },
    { homeAway: "away", score: "0", team: { id: "364", shortDisplayName: "Grizzlies" } }] }] });

test("NBA: national TV by name, local stations as League Pass", () => {
  const big = nbaGame(nba([{ market: "national", names: ["NBC"] }, { market: "home", names: ["Spectrum"] }]));
  assert.deepEqual([big.featured, big.tv, big.score], [true, ["NBC"], null]);
  const local = nbaGame(nba([{ market: "away", names: ["NBA League Pass", "KSBI"] }]));
  assert.deepEqual([local.featured, local.tv], [false, ["League Pass"]]);
  assert.equal(local.away.id, "nba-364"); // never Liverpool's id
  const live = nbaGame(nba([], { status: { type: { state: "in", name: "STATUS_IN_PROGRESS", shortDetail: "3:24 - 3rd" } } }));
  assert.deepEqual([live.state, live.clock], ["live", "3:24 - 3rd"]);
  assert.equal(nbaGame(nba([], { notes: [{ headline: "NBA Paris Game" }] })).uk, "Prime Video");
});

const bout = (date, state, a, b, won) => ({ date, status: { type: { state } }, broadcasts: [{ names: ["Paramount+"] }],
  competitors: [{ athlete: { displayName: a }, winner: won === a }, { athlete: { displayName: b }, winner: won === b }] });
const card = (s1, s2, s3) => ({ id: "4", name: "UFC 336: Van vs. Kape", date: "2027-01-31T00:00Z", competitions: [
  bout("2027-01-31T00:00Z", s1, "P1", "P2", s1 === "post" && "P1"),
  bout("2027-01-31T02:00Z", s2, "C1", "C2", ""),
  bout("2027-01-31T02:00Z", s3, "Manel Kape", "Joshua Van", s3 === "post" && "Joshua Van")] });

test("UFC: the main card's time, the main event first, hidden with the scores", () => {
  assert.equal(ufcEvent(card("pre", "pre", "pre")).start, "2027-01-31T02:00:00.000Z");
  assert.equal(ufcEvent(card("post", "pre", "pre")).state, "live"); // between two bouts
  const done = ufcEvent(card("post", "post", "post"));
  assert.equal(done.state, "post");
  assert.deepEqual(done.fights, [{ won: "Joshua Van", lost: "Manel Kape" }, { drawn: ["C1", "C2"] }]);
  const out = withScores(done, false);
  assert.equal("fights" in out, false);
  assert.equal(out.hidden, true);
});

test("darts: the clock decides, and there is no result to hide", () => {
  const at = (iso, id) => dartsGames(Date.parse(iso)).find((g) => g.id === id);
  assert.equal(at("2027-01-03T19:00Z", "d2027010320").state, "pre");
  assert.equal(at("2027-01-03T21:00Z", "d2027010320").state, "live");
  assert.equal(at("2027-01-04T09:00Z", "d2027010320").state, "post");
  assert.equal(withScores(at("2027-01-04T09:00Z", "d2027010320"), false).hidden, false);
  const all = dartsGames(0);
  assert.equal(new Set(all.map((g) => g.id)).size, all.length);
  assert.equal(all.find((g) => g.round === "Finals night").start.slice(0, 10), "2027-05-27");
  assert.ok(all.filter((g) => g.title === "Premier League Darts").every((g) => new Date(g.start).getUTCDay() === 4));
});

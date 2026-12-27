import { test } from "node:test";
import assert from "node:assert/strict";
import {
  espnDay, f1Sessions, footballGame, footballSeason, golfRounds, gpName, nflGame, usTv, withScores,
} from "../board.js";
import { icelandGame } from "../iceland.js";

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

test("NFL joins the schedule with the score, by nickname", () => {
  const e = { id: "7", date: "2026-12-25T01:15Z", home: "Philadelphia Eagles", away: "San Francisco 49ers",
    label: "Week 16", tv: ["Prime Video"], state: "post", tbc: false };
  const s = { id: "7", date: e.date, state: "post", detail: "", home: { score: 13 }, away: { score: 17 } };
  const g = nflGame(e, s);
  assert.deepEqual([g.home.id, g.home.name, g.away.name], ["nfl-eagles", "Eagles", "49ers"]);
  assert.deepEqual(g.score, { h: 13, a: 17, pens: null });
  assert.equal(nflGame(e, undefined).score, null); // preseason has no score source
  assert.equal(nflGame({ ...e, home: null, away: null, title: "Wild Card" }).title, "Wild Card");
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

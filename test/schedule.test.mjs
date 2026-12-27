process.env.TZ = "Atlantic/Reykjavik";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays, backSoon, countdown, dayName, dayOf, daysBetween, fold, headline, myNext, nightOf, sportsInSeason, today,
} from "../src/schedule.js";

const NOW = Date.parse("2026-12-27T14:38:00Z");
const g = (id, start, more = {}) => ({ id, start, sport: "football", comp: "pl", state: "pre", tbc: false,
  home: { id: "1", name: "A" }, away: { id: "2", name: "B" }, ...more });
const lfc = { home: { id: "364", name: "Liverpool" } };

test("a game after midnight belongs to the evening before, and says so", () => {
  const late = g("n", "2026-12-28T01:20:00Z");
  assert.equal(dayOf(late), "2026-12-27");
  assert.equal(nightOf(late), "Mon");
  assert.equal(nightOf(g("e", "2026-12-27T19:00:00Z")), "");
  assert.equal(today(Date.parse("2026-12-28T02:00:00Z")), "2026-12-27");
  assert.equal(today(Date.parse("2026-12-28T06:30:00Z")), "2026-12-28");
});

test("a game with no kickoff time yet stays on its own date", () => {
  assert.equal(dayOf(g("t", "2027-01-10T05:00:00Z", { tbc: true })), "2027-01-10");
});

test("days count across a new year", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(daysBetween("2026-12-27", "2027-01-21"), 25);
  assert.equal(dayName("2026-12-26", "2026-12-27"), "Yesterday");
  assert.equal(dayName("2026-12-30", "2026-12-27"), "Wed");
});

test("the headline is your live game, then your next, then anyone's", () => {
  const other = g("o", "2026-12-27T16:30:00Z");
  const next = g("m", "2026-12-30T20:15:00Z", lfc);
  assert.equal(headline([other, next], NOW).id, "m");
  assert.equal(headline([other], NOW).id, "o");
  const live = g("l", "2026-12-27T14:00:00Z", { ...lfc, state: "live" });
  assert.equal(headline([live, other, next], NOW).id, "l");
  assert.equal(headline([g("x", "2027-01-10T05:00:00Z", { ...lfc, tbc: true })], NOW), null);
  assert.deepEqual(myNext([other, next], NOW, next), []);
});

test("a sport on a break leaves the filters and waits under Back soon", () => {
  const games = [g("a", "2026-12-30T20:15:00Z"),
    { id: "r", sport: "f1", state: "pre", start: "2027-03-12T11:30:00Z", title: "Bahrain Grand Prix" }];
  assert.deepEqual(sportsInSeason(games, NOW), ["football"]);
  const soon = [{ sport: "golf", title: "The American Express", start: "2027-01-21T05:00Z" }];
  assert.deepEqual(backSoon(games, soon, NOW).map((s) => [s.sport, s.title, s.inDays]),
    [["golf", "The American Express", 25], ["f1", "Bahrain Grand Prix", 75]]);
});

test("the countdown never goes below zero", () => {
  assert.deepEqual(countdown(-5), { days: 0, hours: 0, min: 0, sec: 0 });
  assert.deepEqual(countdown(90061000), { days: 1, hours: 1, min: 1, sec: 1 });
});

test("a long NBA night leads with national TV, a short one shows it all", () => {
  const night = (n) => Array.from({ length: n }, (_, i) => g(String(i), "2026-12-28T00:00:00Z", { comp: "nba", featured: i === 2 }));
  assert.deepEqual(fold(night(9)).map((x) => x.id), ["2"]);
  assert.equal(fold(night(4)).length, 4);
  assert.equal(fold(Array.from({ length: 9 }, (_, i) => g(String(i), "2026-12-28T00:00:00Z"))).length, 9);
});

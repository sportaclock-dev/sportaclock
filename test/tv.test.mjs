import { test } from "node:test";
import assert from "node:assert/strict";
import { ukSlot, ukTv } from "../src/tv.js";

const on = (comp, iso) => ukTv({ sport: "football", comp, kickoff: Date.parse(iso) });

test("UK slots are read in London time, across the clock change", () => {
  assert.equal(ukSlot(Date.parse("2026-10-10T14:00:00Z")), "Sat 15:00"); // BST
  assert.equal(ukSlot(Date.parse("2026-11-07T15:00:00Z")), "Sat 15:00"); // GMT
});

test("Premier League: blackout, TNT at 12:30, either one midweek, Sky otherwise", () => {
  assert.equal(on("pl", "2026-10-10T14:00:00Z"), "Not shown");
  assert.equal(on("pl", "2026-10-10T11:30:00Z"), "TNT Sports");
  assert.equal(on("pl", "2026-10-11T15:30:00Z"), "Sky Sports"); // Sunday 16:30
  assert.equal(on("pl", "2026-10-10T16:30:00Z"), "Sky Sports"); // Saturday 17:30
  assert.equal(on("pl", "2026-12-30T20:15:00Z"), "Sky or TNT Sports"); // a Wednesday
});

test("the cups", () => {
  assert.equal(on("fa", "2027-01-09T17:15:00Z"), "TNT Sports");
  assert.equal(on("fa", "2027-01-09T15:00:00Z"), "Not shown");
  assert.equal(on("lc", "2027-01-13T20:00:00Z"), "Sky Sports");
  assert.equal(on("cl", "2027-01-19T20:00:00Z"), "TNT Sports, Prime");
});

test("other sports, and none for Besta deildin", () => {
  assert.equal(ukTv({ sport: "f1", kickoff: 0 }), "Sky Sports F1");
  assert.equal(ukTv({ sport: "golf", kickoff: 0 }), "Sky Sports Golf");
  assert.equal(ukTv({ sport: "nfl", kickoff: 0 }), "DAZN");
  assert.equal(on("is", "2026-05-01T19:15:00Z"), null);
});

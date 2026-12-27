/* ============================================================
   Where to watch in the UK.

   No free feed carries UK channels per match. ESPN has none for
   football, TheSportsDB's free tier lists a couple of countries at
   random, and the Premier League's own API answers for whichever
   country is asking (our server isn't in the UK). So this follows
   the rights deals, which run for years:

     Premier League 2025–29  Sky Sports has most live games, TNT Sports
                             the Saturday 12:30s, and Saturday 15:00
                             kickoffs aren't shown in the UK at all.
                             TNT also has two whole midweek rounds, and
                             nothing in the fixture list says which two.
     FA Cup 2025–29          TNT Sports, again except Saturday 15:00.
     League Cup to 2027      Sky Sports, with some games on ITV.
     Champions League        TNT Sports, one Tuesday game a week on
                             Prime Video.
     F1                      Sky Sports F1, every session.
     Golf                    Sky Sports Golf (PGA Tour, team events).
     NFL                     DAZN has every game; Sky Sports a selection.
     NBA                     League Pass has every game. Sky Sports and
                             Prime Video each show a selection, and nothing
                             we can read says which. The games played in
                             Europe are on Prime (set in board.js).
     UFC                     TNT Sports through 2027; some numbered cards
                             have been pay-per-view.
     Darts                   per tournament, in darts.js.

   A rule, not a listing: a specially picked or moved game can differ.
   ============================================================ */

const LONDON = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", weekday: "short",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

// Saturday 3pm kickoffs may not be broadcast in the UK.
const NOT_SHOWN = "Not shown";

// "Sat 15:00" in UK time, whatever the viewer's own timezone.
export function ukSlot(ts) {
  const p = Object.fromEntries(LONDON.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.hour}:${p.minute}`;
}

export function ukTv(ev) {
  if (ev.uk) return ev.uk;
  const key = ev.sport === "football" ? ev.comp : ev.sport;
  switch (key) {
    case "pl": {
      const slot = ukSlot(ev.kickoff);
      if (slot === "Sat 15:00") return NOT_SHOWN;
      if (slot === "Sat 12:30") return "TNT Sports";
      if (/^(Tue|Wed|Thu)/.test(slot)) return "Sky or TNT Sports";
      return "Sky Sports";
    }
    case "fa": return ukSlot(ev.kickoff) === "Sat 15:00" ? NOT_SHOWN : "TNT Sports";
    case "lc": return "Sky Sports";
    case "cl": return "TNT Sports, Prime";
    case "f1": return "Sky Sports F1";
    case "golf": return "Sky Sports Golf";
    case "nfl": return "DAZN";
    case "nba": return "League Pass";
    case "ufc": return "TNT Sports";
    default: return null; // Besta deildin isn't shown in the UK
  }
}

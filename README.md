# Sportaclock

**Ready. Tick. Kick.** — [www.sportaclock.com](https://www.sportaclock.com)

One day at a time: results, what's on now and what's next, in your own
timezone, with where to watch it in the UK and the US. Behind that a page per
sport, with the tables and the latest results, and a page per team in football,
the NFL and the NBA.

## What it covers

| Sport | Competitions | Source |
| --- | --- | --- |
| Football | Premier League, Champions League | ESPN (public endpoint) |
| Football | FA Cup, League Cup — games with a Premier League club | ESPN |
| Football | Besta deildin (Iceland) | TheSportsDB |
| NFL | The whole season and the playoffs | ESPN |
| NBA | Every game for the coming weeks | ESPN |
| UFC | Every event, with the main card's results | ESPN |
| Darts | The big PDC tournaments, no results | Typed in, `darts.js` |
| Formula 1 | Every session, calendar and top three | ESPN |
| Golf | PGA Tour rounds and tee times | ESPN, ranking from OWGR |

## Scores are a choice

Until December 2026 this site never sent a score: they were stripped on the
server for everyone. The owner changed that. Scores now show, and **Hide
scores** brings the old behaviour back for whoever wants it.

What didn't change is where it happens. With the switch on, the browser asks
with `?scores=0` and `withScores()` in `board.js` removes everything that gives
a result away: score, scorers, shoot-out, podium and the weekend tee times in
golf, which go out in order of score. `sports.js` does the same for tables,
standings, goal tallies and golf's winners. A hidden score was never sent, so no
bug in the page can show it. One game is opened with `/api/score/:id`.

A new field that tells a result must be withheld in one of those two, with a
test.

## How it's put together

```
index.html          page shell, meta tags, fonts
src/App.jsx         the frame around every page, and which page it is
src/Today.jsx       the front page
src/Sport.jsx       a page per sport and a page per team
src/ui.jsx          what they share: a link, a game, a list of games, a table
src/data.js         everything the page fetches
src/routes.js       the addresses, used by the page and the server
src/schedule.js     which day a game is on, what is yours, what is on a break
src/tv.js           UK channels, from the broadcasting deals
src/styles.css      all styling; every colour is a token, light and dark
server.js           Express: routes and static hosting
pages.js            index.html with the right title and address for each page
board.js            every sport as one list, live scores
sports.js           tables, golf's winners, teams and squads
source.js           fetching from ESPN and remembering the answer
iceland.js          Besta deildin
darts.js            the PDC calendar, updated by hand
nfl.js  golf.js     the NFL schedule and the golf rounds
espn.js             the one door to ESPN, with a shared circuit breaker
```

| Route | Returns |
| --- | --- |
| `GET /api/board` | the whole season, every sport |
| `GET /api/live` | games within twelve hours of now; the page asks every 30 s while one is on |
| `GET /api/score/:id` | one game with its result |
| `GET /api/sport/:sport` | that sport's tables, and golf's latest winners |
| `GET /api/team/:sport/:id` | where a team stands, and its squad |

All but `/api/score` take `?scores=0`.

The pages are `/`, `/football`, `/nfl`, `/nba`, `/ufc`, `/darts`, `/f1`, `/golf`
and `/football/liverpool-364`, where only the number counts. Only a team in one of
the tables has a page, so no made-up address is passed on to ESPN.

Until December 2026 `/nfl` was **NFL á íslensku**, a site of its own with
articles, a glossary and a page per player. It was more than anybody read. Its
old addresses redirect to the NFL page and the code is in git, last seen in
commit 2f56041.

### Days

A game at 01:20 is listed under the evening before, marked with its real
weekday: that is the night you stay up for it. The day turns at six in the
morning (`dayOf()`). Games with no kickoff time yet are stored by ESPN as
midnight US Eastern and stay on their American date.

A sport with nothing on for ten days moves to **Back soon** on the front page,
with the date it returns.

### Football from ESPN

- `scoreboard?dates=2026&limit=1000` answers with a whole **calendar** year, so
  a season takes two calls and is filtered on `season.year`.
- A date **range** (`dates=20261219-20270104`) answers 400. The same thing broke
  the NFL tab in September 2026.
- A single day (`dates=20261227`) is what the live scores use. The day is the US
  Eastern one.
- Shoot-out kicks are listed among the goals, flagged `shootout`. On an own goal
  `team` is the side it counts for.
- A match that hasn't started has the score 0–0.

The season is fetched hourly and a day being played every 25 seconds. An
expired answer is served while its replacement is fetched, and everything is
fetched once at boot, so nobody waits for it.

### NBA, UFC and darts

- **NBA** is read a month at a time. A night with more than four games shows the
  ones on US national TV and folds the rest (`fold()`).
- **UFC** is one row per event at the time the main card starts. ESPN's own event
  date is the first prelim.
- **Darts** has no free feed, so `darts.js` is typed in from the PDC's calendar
  and needs a visit a few times a year: start times, and the next season.

### Tables and squads

- Tables are at `apis/v2/sports/<sport>/standings`, not under `site/v2`, where the
  answer is empty. The NFL needs `?level=3` for its divisions. The order inside a
  group means nothing, so `sports.js` sorts by rank or playoff seed.
- ESPN's football `coach` names people who left years ago, so it is only shown for
  the NFL and the NBA. The venue on its team pages is as unreliable (8 of 62 were
  wrong in December 2026), so `ground()` takes it from the home games.
- A squad's appearances and goals are from one competition, not the season.
- **The stars of an NBA team** are picked in `pickStars()` from this season's
  averages, salary and honours. Averages come from
  `teams/<id>/athletes/statistics`, honours from `athletes/<id>/bio` on
  `site.web.api.espn.com`, one call per player and kept for a week.
- UFC rankings exist but are years old. Golf's table is empty.
- **Never ask for a whole year of golf to get results**: it is 32 MB. A month is
  one or two.

### Channels

ESPN lists US channels per game. Some are announced late, and then the page
says so. No free feed has UK channels per game, so `src/tv.js` follows the
deals. It is a rule, not a listing: two midweek Premier League rounds are on
TNT and nothing in the fixture list says which.

### Notes on golf

One row per round, with the tee times of the players in `GOLF_PINNED` and the
world top ten under it. What ESPN actually provides, confirmed by probing the live feed:

- `/pga/scoreboard` alone returns **one tournament**. Adding `?dates=YYYY`
  returns the whole season — 48 events — which is where the schedule comes
  from. Future events come back with **no competitors**: ESPN only publishes a
  field during tournament week, so the tab lists the next six tournaments and
  their tee times fill in on their own a few days out.
- Events carry `date` and `endDate`, **not** `startDate`. Looking for the
  latter is what made an earlier version think there were no dates at all.
- Courses live only on the **leaderboard** response, at `events[0].courses[0]`.
  The scoreboard has no venue data whatsoever, so the route fetches a
  leaderboard per tournament, in parallel, tolerating individual failures.
- Per-round tee times live at `competitors[].linescores[].{period, teeTime}`.
  `competitors[].status.teeTime` holds only the current round and is used as a
  fallback.
- **Rounds 1 and 2 are published together** before play starts. Rounds 3 and 4
  appear mid-tournament, once the cut sets the draw.
- Event objects carry **no `startDate`**, so every date is derived from the tee
  times themselves.
- The course is **not** at `competitions[0].venue`, which came back empty
  against the live feed. `placeOf()` therefore tries every plausible path —
  `competitions[0].venue`, `.course`, `.courses[0]`, `events[0].courses[0]` —
  and takes the first that yields a name or a city.
- ESPN carries **no world ranking at all**. Probing a competitor object gives
  `id, uid, movement, earnings, sortOrder, amateur, featured, status, score,
  linescores, statistics, athlete` and an athlete of `id, uid, guid,
  displayName, shortName, lastName, amateur, headshot, flag, links`. Nothing
  ranking-shaped. Its three ranking endpoints are also dead: `/pga/rankings`
  500s, `/golf/rankings` 404s, `/pga/standings` is empty. Hence OWGR.

#### World rankings, from OWGR

owgr.com is a Next.js app that calls its own backend, which is what the site
uses:

```
GET https://apiweb.owgr.com/api/owgr/rankings/getRankings
      ?regionId=0&pageSize=30&pageNumber=1&countryId=0&sortString=Rank+ASC
```

Entries carry `rank`, a nested `player` object, `lastWeekRank`,
`endLastYearRank` and a pile of points maths. Only `rank`, the flattened
player name, `lastWeek` and a derived `movement` are forwarded.

This is **not a published API** — it's internal plumbing that can change or be
withdrawn, and the site sits behind Akamai, which may challenge a server-side
request. So the whole thing is optional by construction: `fetchRankings()` has
its own 12-hour cache (the ranking only moves on Sundays) and its own
try/catch, and a failure there is logged and swallowed. Tee times still ship,
the frontend falls back to `GOLF_TOP10_FALLBACK`, and the page says plainly
that the ranking is unavailable. Rankings can never take the golf tab down.

#### Where it's being played

`courses[0]` reliably carries a **name**; whether it carries an `address` is
inconsistent. So `placeOf()` tries every plausible path, accepts either a
structured `address` or a bare `"Detroit, MI"` string, and prefers a candidate
that has location data over one with only a name.

Whatever it finds is then enriched: `MI` becomes Michigan, `UAE` becomes United
Arab Emirates, a US state with no country stated implies the United States, and
the country maps to a continent from a built-in table — no sports feed carries a
continent. The parts are composed into one `where` string, skipping anything
missing rather than leaving a gap:

```
Detroit · Michigan · United States · North America
Dubai · United Arab Emirates · Asia
```

If ESPN gives no address, the course name shows alone and no location is
invented.

### Two failures worth remembering

**A throttled request is not an empty result.** The round sweep caught errors
with a bare `catch` and counted them as "this round has no games". Once
TheSportsDB's free tier began throttling, three throttled calls in a row looked
like three empty rounds and the sweep gave up — freezing the league on
matchday 3. It went unnoticed for months because in April rounds 1–3 *were* the
whole season. `tsdbTry()` now separates the two, backs off and retries, and the
cheap `eventsnextleague` call runs **first** so upcoming fixtures are banked
before any rate limit can bite.

**Don't pretend to be a browser from a datacentre.** `golf.js` sent a spoofed
Chrome `User-Agent` to ESPN (added for OWGR, then applied to everything) and
started getting 403s, while `nfl.js` — a plain `fetch`, no headers — kept
working. Those headers are now scoped to OWGR alone. The ESPN request volume
also dropped from ~42/hour to ~8 by caching venues alongside the calendar and
re-fetching only the active tournament each cycle.

### Notes on the Iceland feed

TheSportsDB's free tier silently caps every event-list endpoint at 5 results,
but a Besta deildin round has 6 games. Event IDs are assigned in sequential
blocks per round and the single-event lookup endpoint isn't capped, so
`fetchIcelandSeason` finds the gaps in the ID sequence and back-fills them one
at a time, throttled to stay inside the rate limit. It runs as a background
refresh so visitors never wait on it.

## Running it

```bash
npm install
npm test
npm run build   # → dist/
npm start       # Express serves dist/ and the API on $PORT, 3000 by default
npm run dev     # Vite, proxying /api to localhost:3000 (run npm start beside it)
```

No keys are needed. `FOOTBALL_DATA_TOKEN`, `GITHUB_TOKEN` and
`UPSTASH_REDIS_REST_URL` / `_TOKEN` were used until December 2026 and can be
removed.

Hosted on Railway via `railway.json` (Nixpacks, `npm start`).

## Owner's preferences

`MINE` in `src/schedule.js` holds the teams that lead the page: Liverpool and
the Philadelphia Eagles, by the ids `board.js` sends. They get the countdown,
the red dot and the "Your teams" list. `GOLF_PINNED` in `board.js` does the same
for golfers.

Channels are UK and US, not Icelandic: those are the subscriptions the owner
has. No calendar export and no notifications, both turned down.

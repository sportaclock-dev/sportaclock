import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ukTv } from "./tv.js";
import {
  COMPS, COMP_NAME, SPORTS, addDays, backSoon, countdown, dayName, dayNumber, dayOf, fold, headline,
  isMine, isMyTeam, longDay, myNext, nameOf, near, nightOf, shortDate, sportsInSeason, timeOf, today,
} from "./schedule.js";
import "./styles.css";

/* ============================================================
   SPORTACLOCK — one day at a time: results, what's on, what's next.

   "Hide scores" is honoured by the server, not by this file: with it on,
   every request says ?scores=0 and the results are never sent.
   ============================================================ */

const DAYS_BACK = 14;
const DAYS_AHEAD = 28;

/* ---------- data ---------- */
const getJson = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
};

function useNow(ms) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, ms);
    // Hidden tabs are throttled, so catch up the moment we're back.
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [ms]);
  return now;
}

const KEY = "sportaclock:hide-scores";
function useHideScores() {
  const [hide, setHide] = useState(() => {
    try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
  });
  const toggle = () => setHide((was) => {
    try { localStorage.setItem(KEY, was ? "0" : "1"); } catch { /* private mode: lasts this visit */ }
    return !was;
  });
  return [hide, toggle];
}

const BOARD_MS = 15 * 60000;
const LIVE_MS = 30000;

function useBoard(hide) {
  const [board, setBoard] = useState(null);
  const [failed, setFailed] = useState(false);
  const [opened, setOpened] = useState({}); // id → that game with its score
  const latest = useRef({});
  latest.current = { board, opened };

  useEffect(() => {
    // Everything below belongs to one setting. An answer that arrives after
    // the switch was flipped is dropped, or it could show a hidden score.
    let alive = true;
    const q = hide ? "?scores=0" : "";
    setOpened({});
    if (hide) setBoard(null);
    let at = 0;

    const load = async () => {
      try {
        const b = await getJson(`/api/board${q}`);
        if (!alive) return;
        at = Date.now();
        setBoard(b);
        setFailed(false);
      } catch { if (alive) setFailed(true); }
    };
    const poll = async () => {
      if (document.hidden) return;
      const { board: b, opened: o } = latest.current;
      if (!b || Date.now() - at > BOARD_MS) return load();
      if (!b.games.some((g) => near(g, Date.now()))) return;
      try {
        const [{ games }, ...again] = await Promise.all([
          getJson(`/api/live${q}`),
          ...Object.values(o).filter((g) => g.state !== "post").map((g) => getJson(`/api/score/${g.id}`)),
        ]);
        if (!alive) return;
        const fresh = new Map(games.map((g) => [g.id, g]));
        setBoard((p) => p && { ...p, games: p.games.map((g) => fresh.get(g.id) || g) });
        if (again.length) setOpened((p) => ({ ...p, ...Object.fromEntries(again.map((g) => [g.id, g])) }));
      } catch { /* the next round tries again */ }
    };
    load();
    const id = setInterval(poll, LIVE_MS);
    document.addEventListener("visibilitychange", poll);
    return () => { alive = false; clearInterval(id); document.removeEventListener("visibilitychange", poll); };
  }, [hide]);

  const open = useCallback(async (id) => {
    try {
      const g = await getJson(`/api/score/${id}`);
      setOpened((p) => ({ ...p, [id]: g }));
    } catch { /* the button stays, to be pressed again */ }
  }, []);

  return { board, failed, opened, open };
}

function useTable(hide) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    if (hide) { setRows([]); return undefined; }
    let alive = true;
    const load = () => getJson("/api/table").then((t) => alive && setRows(t.rows)).catch(() => {});
    load();
    const id = setInterval(load, 10 * 60000);
    return () => { alive = false; clearInterval(id); };
  }, [hide]);
  return rows;
}

/* ---------- small pieces ---------- */
// ESPN's crests are 500px files; its own resizer cuts them to size.
const small = (url) => (url.startsWith("https://a.espncdn.com/i/")
  ? `https://a.espncdn.com/combiner/i?img=${url.slice("https://a.espncdn.com".length)}&w=56&h=56`
  : url.includes("thesportsdb.com") ? `${url}/tiny` : url);

function Crest({ team }) {
  if (!team.logo) return <span className="crest" />;
  return <img className="crest" src={small(team.logo)} alt="" loading="lazy" decoding="async" />;
}

const ukOf = (g) => ukTv({ ...g, kickoff: Date.parse(g.start) });

function Channels({ g, line }) {
  const uk = ukOf(g);
  if (!uk && !g.tv.length) return null;
  return (
    <div className={line ? "tv tv--line" : "tv"}>
      <span><i>UK</i> <b>{uk || "Not listed"}</b></span>
      <span><i>US</i> <b>{g.tv.slice(0, 2).join(", ") || "Not listed yet"}</b></span>
    </div>
  );
}

const highlights = (g) => {
  const what = [nameOf(g), g.home ? COMP_NAME[g.comp] : `${g.round} ${SPORTS[g.sport]}`,
    new Date(g.start).getFullYear(), "highlights"].join(" ");
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(what)}`;
};

/* ---------- top ---------- */
function Headline({ g, hide }) {
  const now = useNow(1000);
  if (!g) return null;
  const live = g.state === "live";
  const uk = ukOf(g);
  const where = [uk && `UK: ${uk}`, g.tv.length > 0 && `US: ${g.tv.slice(0, 2).join(", ")}`].filter(Boolean).join(" · ");
  const c = countdown(Date.parse(g.start) - now);
  const cells = [[c.days, "days"], [c.hours, "hours"], [c.min, "min"], [c.sec, "sec"]].slice(c.days ? 0 : 1);
  return (
    <section className="next" aria-label={live ? "On now" : "Next game"}>
      <div className="in">
        <div>
          <h1>{nameOf(g)}</h1>
          <p>
            {live ? "On now" : `${shortDate(dayOf(g))}, ${timeOf(g)}`}
            {`, ${g.home ? COMP_NAME[g.comp] : g.round}`}
          </p>
          {where && <p>{where}</p>}
        </div>
        {live ? (
          <div className="count">
            {g.score && !hide
              ? <div><strong>{g.score.h}–{g.score.a}</strong><span>{g.clock || "Live"}</span></div>
              : <div><strong>Live</strong><span>{g.clock || `since ${timeOf(g)}`}</span></div>}
          </div>
        ) : (
          <div className="count" role="timer">
            {cells.map(([n, unit], i) => (
              <div key={unit}><strong>{i ? String(n).padStart(2, "0") : n}</strong><span>{unit}</span></div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Days({ base, day, busy, onPick }) {
  const box = useRef(null);
  const keys = useMemo(
    () => Array.from({ length: DAYS_BACK + DAYS_AHEAD + 1 }, (_, i) => addDays(base, i - DAYS_BACK)), [base]);
  // Keep the chosen day in the middle of the strip. scrollIntoView would
  // move the page as well.
  useEffect(() => {
    const el = box.current?.querySelector("[aria-pressed=true]");
    if (el) box.current.scrollLeft = el.offsetLeft - (box.current.clientWidth - el.offsetWidth) / 2;
  }, [day, base]);
  return (
    <nav className="days" ref={box} aria-label="Day">
      {keys.map((k) => (
        <button key={k} aria-pressed={k === day} aria-label={longDay(k)}
          className={busy.has(k) ? "" : "empty"} onClick={() => onPick(k)}>
          {dayName(k, base)}<b>{dayNumber(k)}</b>
        </button>
      ))}
    </nav>
  );
}

/* ---------- one game ---------- */
function Goals({ g }) {
  const side = (s) => g.goals.filter((x) => x.side === s)
    .map((x) => `${x.name} ${x.min}${x.kind ? ` (${x.kind})` : ""}`).join(", ");
  return ["h", "a"].map((s) => side(s) && (
    <p key={s}><b>{(s === "h" ? g.home : g.away).name}</b> {side(s)}</p>
  ));
}

function When({ g }) {
  if (g.state === "off") return <div className="when">Off</div>;
  const night = nightOf(g);
  if (g.state === "live") return <div className="when">{g.clock || "Live"}<small>{g.clock ? "Live" : timeOf(g)}</small></div>;
  if (g.state === "post") {
    const how = g.score?.pens ? "Pens" : g.score?.aet ? "AET" : g.home ? "FT" : "Done";
    return <div className="when">{how}<small>{timeOf(g)}</small></div>;
  }
  return <div className="when">{timeOf(g)}{night && <small>{night}</small>}</div>;
}

function Game({ g: sent, full, onOpen }) {
  const g = full || sent;
  const [more, setMore] = useState(null); // null: until told otherwise, yours are open
  const s = g.score;
  const lead = s && (s.h - s.a || (s.pens ? s.pens.h - s.pens.a : 0));
  const tees = g.tees || [];
  const podium = g.podium || [];
  const over = g.state === "post";
  // Hidden by the server, and not opened yet.
  const locked = g.sport === "golf" ? g.teesTell && !g.tees : Boolean(g.hidden);
  const fights = g.fights || [];
  const hasMore = !locked && over && g.sport !== "golf" && g.sport !== "darts";
  const showMore = hasMore && (more ?? (isMine(g) && g.goals.length > 0));

  const names = g.home && g.away ? (
    <>
      {[[g.home, lead > 0], [g.away, lead < 0]].map(([t, won], i) => (
        <div key={i} className={`team${won ? " won" : ""}${isMyTeam(t) ? " mine" : ""}`}>
          <Crest team={t} /><span>{t.name}</span>
        </div>
      ))}
    </>
  ) : (
    <div className="solo"><b>{g.title}</b><span>{[g.round, g.venue].filter(Boolean).join(", ")}</span></div>
  );

  return (
    <article className={`game${g.state === "live" ? " live" : ""}`}>
      <When g={g} />
      <div className="who">{names}</div>
      {g.state === "off" ? <div className="off">Postponed or cancelled</div>
        : locked ? (
          <button className="show" onClick={() => onOpen(g.id)}>
            {g.sport === "golf" ? "Show tee times" : g.home ? "Show score" : "Show result"}
          </button>
        ) : s ? (
          <div className="score">
            {[[s.h, s.pens?.h, lead < 0], [s.a, s.pens?.a, lead > 0]].map(([n, p, lost], i) => (
              <div key={i} className={lost ? "lost" : ""}>{p != null && <small>({p})</small>} {n}</div>
            ))}
          </div>
        ) : over ? <span /> : g.state === "live" ? <span /> : <Channels g={g} />}

      {(g.state === "live" || (over && locked)) && <div className="note"><Channels g={g} line /></div>}
      {!locked && podium.length > 0 && (
        <div className="note">{podium.map((p, i) => <span key={p} className="place"><i>{i + 1}</i> {p}</span>)}</div>
      )}
      {!locked && fights.length > 0 && (
        <div className="note">
          {(showMore || g.state === "live" ? fights : fights.slice(0, 1)).map((f) => (
            <p key={f.won || f.drawn.join()}>
              {f.won ? <><b>{f.won}</b> beat {f.lost}</> : `${f.drawn.join(" v ")}, no winner`}
            </p>
          ))}
        </div>
      )}
      {g.sport === "darts" && (g.card.length > 0 || over) && (
        <div className="note">
          {g.card.map((m) => <span key={m} className="place">{m}</span>)}
          {over && <a href="https://www.pdc.tv/" target="_blank" rel="noopener noreferrer">Results on pdc.tv</a>}
        </div>
      )}
      {!locked && tees.length > 0 && (
        <div className="note tees">
          {tees.map((t) => (
            <span key={t.time + t.who} className={t.mine ? "place mine" : "place"}>
              <i>{timeOf({ start: t.time })}</i> {t.who}
            </span>
          ))}
        </div>
      )}
      {g.sport === "golf" && locked && (
        <div className="note">Weekend rounds go out in order of score, so the times give the leaders away.</div>
      )}
      {showMore && (
        <div className="note">
          <Goals g={g} />
          <a href={highlights(g)} target="_blank" rel="noopener noreferrer">Highlights on YouTube</a>
        </div>
      )}
      {hasMore && (
        <button className="more" aria-expanded={showMore} aria-label={`Details, ${nameOf(g)}`}
          onClick={() => setMore(!showMore)} />
      )}
    </article>
  );
}

function Comp({ name, list, all, opened, onOpen }) {
  const [open, setOpen] = useState(false);
  const short = all ? list : fold(list);
  const shown = open ? list : short;
  const same = list[0].home && list[0].round && list.every((g) => g.round === list[0].round);
  return (
    <section>
      <h2>{name}{same && <small>{list[0].round}</small>}</h2>
      {shown.map((g) => <Game key={g.id} g={g} full={opened[g.id]} onOpen={onOpen} />)}
      {short.length < list.length && (
        <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show fewer" : `Show all ${list.length} games`}
        </button>
      )}
    </section>
  );
}

/* ---------- the side column ---------- */
function Table({ rows }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p className="none">The table isn't available right now.</p>;
  // The top six, and yours if it isn't among them.
  const shown = all ? rows : rows.filter((r, i) => i < 6 || isMyTeam(r));
  return (
    <>
      <table>
        <thead><tr><th aria-label="Position" /><th>Team</th><th>P</th><th>GD</th><th>Pts</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.id} className={isMyTeam(r) ? "mine" : ""}>
              <td>{r.rank}</td>
              <td><Crest team={r} />{r.name}</td>
              <td>{r.played}</td>
              <td>{r.gd > 0 ? `+${r.gd}` : String(r.gd).replace("-", "−")}</td>
              <td>{r.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="link" onClick={() => setAll(!all)}>{all ? "Show less" : "Full table"}</button>
    </>
  );
}

const Line = ({ title, sub, right, rightSub }) => (
  <div className="line">
    <span><b>{title}</b><small>{sub}</small></span>
    <span><b>{right}</b><small>{rightSub}</small></span>
  </div>
);

/* ============================================================ */
export default function App() {
  const now = useNow(30000);
  const base = today(now);
  const [hide, toggleHide] = useHideScores();
  const { board, failed, opened, open } = useBoard(hide);
  const table = useTable(hide);
  const [picked, setPicked] = useState(null); // null follows today, past midnight too
  const [sport, setSport] = useState("all");
  const day = picked || base;

  const games = board?.games || [];
  const inSeason = useMemo(() => sportsInSeason(games, now), [games, now]);
  const wanted = useMemo(
    () => (sport === "all" ? games : games.filter((g) => g.sport === sport)), [games, sport]);
  const busy = useMemo(() => new Set(wanted.map(dayOf)), [wanted]);
  const list = wanted.filter((g) => dayOf(g) === day);
  const top = headline(games, now);
  const mine = myNext(games, now, top);
  const soon = backSoon(games, board?.soon || [], now);
  const later = list.length ? null : wanted.find((g) => dayOf(g) > day);
  const pick = (k) => setPicked(k === base ? null : k);

  return (
    <>
      <header>
        <div className="in">
          <button className="logo" onClick={() => { setPicked(null); setSport("all"); }} aria-label="Sportaclock, back to today">
            <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <circle cx="14" cy="16" r="9.8" /><path d="M11 2.5h6M14 2.5v3.4" /><path className="hand" d="M14 16l4-4" />
            </svg>
            Sportaclock
          </button>
          <button className="switch" aria-pressed={hide} onClick={toggleHide}>Hide scores<i /></button>
        </div>
      </header>

      <Headline g={top && (opened[top.id] || top)} hide={hide && !opened[top?.id]} />

      <main className="in">
        <Days base={base} day={day} busy={busy} onPick={pick} />
        <div className="cols">
          <div>
            {inSeason.length > 1 && (
              <div className="pick" role="group" aria-label="Sport">
                {["all", ...inSeason].map((s) => (
                  <button key={s} aria-pressed={s === sport} onClick={() => setSport(s)}>
                    {s === "all" ? "All" : SPORTS[s]}
                  </button>
                ))}
              </div>
            )}

            {!board && (
              <p className="none" role="status">
                {failed ? "The schedule didn't load. Trying again in a moment." : "Loading the schedule…"}
              </p>
            )}
            {board?.failed.length > 0 && (
              <p className="warn" role="status">
                {board.failed.map((s) => SPORTS[s]).join(" and ")} isn't loading right now, so some games are missing here.
              </p>
            )}
            {COMPS.map(([id, name]) => {
              const l = list.filter((g) => g.comp === id);
              return l.length > 0 && (
                <Comp key={`${id} ${day}`} name={name} list={l} all={sport !== "all"} opened={opened} onOpen={open} />
              );
            })}
            {board && !list.length && (
              <div className="none">
                <p>Nothing on {day === base ? "today" : longDay(day)}{sport === "all" ? "" : ` in ${SPORTS[sport]}`}.</p>
                {later && (
                  <button className="link" onClick={() => pick(dayOf(later))}>
                    Go to {longDay(dayOf(later))}
                  </button>
                )}
              </div>
            )}
          </div>

          <aside>
            <section>
              <h2>Premier League</h2>
              {hide ? <p className="none">Hidden, because the table gives results away.</p> : <Table rows={table} />}
            </section>
            {mine.length > 0 && (
              <section>
                <h2>Your teams</h2>
                {mine.map((g) => (
                  <Line key={g.id} title={nameOf(g)} sub={g.home ? COMP_NAME[g.comp] : g.round}
                    right={shortDate(dayOf(g))} rightSub={[timeOf(g), nightOf(g)].filter(Boolean).join(" ")} />
                ))}
              </section>
            )}
            {soon.length > 0 && (
              <section>
                <h2>Back soon</h2>
                {soon.map((s) => (
                  <Line key={s.sport} title={SPORTS[s.sport]} sub={s.title}
                    right={shortDate(s.key)} rightSub={`${s.inDays} days`} />
                ))}
              </section>
            )}
          </aside>
        </div>
      </main>

      <footer>
        <div className="in">
          <p>Times are shown in your own time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Games after midnight are listed with the evening before.</p>
          <p>US channels are listed per game by ESPN. UK channels follow the broadcasting deals, so a single game can differ. Fixtures and results come from ESPN and TheSportsDB, the darts calendar from the PDC.</p>
        </div>
      </footer>
    </>
  );
}

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  COMPS, COMP_NAME, SPORTS, addDays, backSoon, countdown, dayName, dayNumber, dayOf, fold, headline,
  longDay, myNext, nameOf, nightOf, shortDate, timeOf, today,
} from "./schedule.js";
import { useNow, useSport } from "./data.js";
import { A, Game, Line, Standings, ukOf } from "./ui.jsx";
/* ============================================================
   The front page: one day at a time.
   ============================================================ */
const DAYS_BACK = 14;
const DAYS_AHEAD = 28;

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

function Comp({ name, list }) {
  const [open, setOpen] = useState(false);
  const short = fold(list);
  const same = list[0].home && list[0].round && list.every((g) => g.round === list[0].round);
  return (
    <section className="box">
      <h2><A to={`/${list[0].sport}`}>{name}</A>{same && <small>{list[0].round}</small>}</h2>
      {(open ? list : short).map((g) => <Game key={g.id} g={g} />)}
      {short.length < list.length && (
        <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show fewer" : `Show all ${list.length} games`}
        </button>
      )}
    </section>
  );
}

export function Today({ now, hide, board, failed, opened }) {
  const base = today(now);
  const [picked, setPicked] = useState(null); // null follows today, past midnight too
  const day = picked || base;
  const pick = (k) => setPicked(k === base ? null : k);
  const { data: football, error } = useSport("football", hide);
  const table = football?.groups[0]?.tables[0];

  const games = board?.games || [];
  const busy = useMemo(() => new Set(games.map(dayOf)), [games]);
  const list = games.filter((g) => dayOf(g) === day);
  const top = headline(games, now);
  const mine = myNext(games, now, top);
  const soon = backSoon(games, board?.soon || [], now);
  const later = list.length ? null : games.find((g) => dayOf(g) > day);

  return (
    <>
      <Headline g={top && (opened[top.id] || top)} hide={hide && !opened[top?.id]} />
      <main className="in">
        <Days base={base} day={day} busy={busy} onPick={pick} />
        <div className="cols">
          <div>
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
              return l.length > 0 && <Comp key={`${id} ${day}`} name={name} list={l} />;
            })}
            {board && !list.length && (
              <div className="none">
                <p>Nothing on {day === base ? "today" : longDay(day)}.</p>
                {later && <button className="link" onClick={() => pick(dayOf(later))}>Go to {longDay(dayOf(later))}</button>}
              </div>
            )}
          </div>

          <aside>
            <section className="box">
              <h2><A to="/football">Premier League</A></h2>
              {hide ? <p className="none">Hidden, because the table gives results away.</p>
                : table ? <Standings table={table} limit={6} />
                : <p className="none">{football || error ? "The table isn't available right now." : "Loading…"}</p>}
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
                  <Line key={s.sport} title={<A to={`/${s.sport}`}>{SPORTS[s.sport]}</A>} sub={s.title}
                    right={shortDate(s.key)} rightSub={`${s.inDays} days`} />
                ))}
              </section>
            )}
          </aside>
        </div>
      </main>
    </>
  );
}

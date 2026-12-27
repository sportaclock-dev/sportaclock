import React, { useCallback, useEffect, useMemo, useState } from "react";
import { SPORTS, parseRoute } from "./routes.js";
import { useBoard, useHideScores, useNow } from "./data.js";
import { A, Games, Go } from "./ui.jsx";
import { Today } from "./Today.jsx";
import { SportPage, TeamPage } from "./Sport.jsx";
import "./styles.css";

/* ============================================================
   SPORTACLOCK — the frame around every page, and which page it is.

   The games are fetched once, here, and stay in memory while you move
   between pages. Today.jsx is the front page, Sport.jsx the sports and
   the teams, ui.jsx the pieces they share.
   ============================================================ */
function usePath() {
  const [at, setAt] = useState({ path: window.location.pathname, visit: 0 });
  useEffect(() => {
    const back = () => setAt((p) => ({ path: window.location.pathname, visit: p.visit }));
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  // `visit` counts clicks, so that the logo on the front page goes back to today.
  const go = useCallback((path) => {
    if (path !== window.location.pathname) window.history.pushState(null, "", path);
    setAt((p) => ({ path, visit: p.visit + 1 }));
    window.scrollTo(0, 0);
  }, []);
  return [at, go];
}

const HOME_TITLE = "Sportaclock — Ready. Tick. Kick.";

export default function App() {
  const now = useNow(30000);
  const [at, go] = usePath();
  const route = parseRoute(at.path);
  const [hide, toggleHide] = useHideScores();
  const { board, failed, opened, open } = useBoard(hide);
  const clubs = useMemo(() => new Set((board?.games || [])
    .filter((g) => g.comp === "pl" || g.comp === "cl").flatMap((g) => [g.home.id, g.away.id])), [board]);
  const shared = useMemo(() => ({ opened, open, clubs }), [opened, open, clubs]);

  let title = HOME_TITLE;
  if (route.page === "sport") title = `${SPORTS[route.sport]} — Sportaclock`;
  if (route.page === "team") {
    const key = route.sport === "football" ? route.id : `${route.sport}-${route.id}`;
    const team = (board?.games || []).flatMap((g) => [g.home, g.away]).find((t) => t?.id === key);
    title = `${team?.name || SPORTS[route.sport]} — Sportaclock`;
  }
  useEffect(() => { document.title = title; }, [title]);

  // The chosen sport must be in sight in the strip on a phone.
  useEffect(() => {
    const el = document.querySelector(".sports [aria-current]");
    if (el) el.parentElement.scrollLeft = el.offsetLeft - (el.parentElement.clientWidth - el.offsetWidth) / 2;
  }, [at.path]);

  return (
    <Go.Provider value={go}>
      <Games.Provider value={shared}>
        <header>
          <div className="in">
            <A to="/" className="logo" aria-label="Sportaclock, back to today">
              <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <circle cx="14" cy="16" r="9.8" /><path d="M11 2.5h6M14 2.5v3.4" /><path className="hand" d="M14 16l4-4" />
              </svg>
              Sportaclock
            </A>
            <button className="switch" aria-pressed={hide} onClick={toggleHide}>Hide scores<i /></button>
            <nav className="sports" aria-label="Sports">
              <A to="/" aria-current={route.page === "today" ? "page" : undefined}>Today</A>
              {Object.entries(SPORTS).map(([id, name]) => (
                <A key={id} to={`/${id}`} aria-current={route.sport === id ? (route.page === "sport" ? "page" : "true") : undefined}>{name}</A>
              ))}
            </nav>
          </div>
        </header>

        {route.page === "sport" ? (
          <SportPage key={route.sport} sport={route.sport} hide={hide} board={board} failed={failed} now={now} />
        ) : route.page === "team" ? (
          <TeamPage key={`${route.sport} ${route.id}`} sport={route.sport} id={route.id} hide={hide} board={board} />
        ) : route.page === "unknown" ? (
          <main className="in">
            <h1 className="title">Nothing here</h1>
            <div className="none"><p>There is no page at this address.</p><A to="/">Go to today</A></div>
          </main>
        ) : (
          <Today key={at.visit} now={now} hide={hide} board={board} failed={failed} opened={opened} />
        )}

        <footer>
          <div className="in">
            <p>Times are shown in your own time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Games after midnight are listed with the evening before.</p>
            <p>US channels are listed per game by ESPN. UK channels follow the broadcasting deals, so a single game can differ. Fixtures, results, tables and squads come from ESPN and TheSportsDB, the golf ranking from OWGR and the darts calendar from the PDC.</p>
          </div>
        </footer>
      </Games.Provider>
    </Go.Provider>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { near } from "./schedule.js";
/* ============================================================
   Everything the page fetches. "Hide scores" is honoured by the server:
   with it on, every request says ?scores=0 and the results are never sent.
   ============================================================ */
const getJson = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw Object.assign(new Error(`${url}: ${r.status}`), { status: r.status });
  return r.json();
};

export function useNow(ms) {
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
export function useHideScores() {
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

export function useBoard(hide) {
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

/* A sport's tables or a team. The answer is kept with the address it came
   from, so one page's table never shows on the next, and one that was
   fetched with scores never outlives the switch. */
function useAnswer(url) {
  const [got, setGot] = useState({});
  useEffect(() => {
    let alive = true;
    let at = 0; // when it was last asked for; 0 after a failure
    const load = () => {
      at = Date.now();
      getJson(url).then(
        (data) => alive && setGot({ url, data }),
        (err) => {
          at = 0;
          if (alive) setGot((p) => (p.url === url && p.data ? p : { url, error: err.status || 1 }));
        },
      );
    };
    // The first time always, or a page opened in a background tab would have
    // nothing to show when it is looked at. After that only while it is seen.
    const again = () => { if (!document.hidden && Date.now() - at > 5 * 60000) load(); };
    load();
    const id = setInterval(again, 60000);
    document.addEventListener("visibilitychange", again);
    return () => { alive = false; clearInterval(id); document.removeEventListener("visibilitychange", again); };
  }, [url]);
  return got.url === url ? got : {};
}
const q = (hide) => (hide ? "?scores=0" : "");
export const useSport = (sport, hide) => useAnswer(`/api/sport/${sport}${q(hide)}`);
export const useTeam = (sport, id, hide) => useAnswer(`/api/team/${sport}/${id}${q(hide)}`);

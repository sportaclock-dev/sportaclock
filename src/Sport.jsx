import React, { useState } from "react";
import {
  SPORTS, coming, dateSpan, form, gamesOf, localKey, onNow, played, shortDate, tournaments,
} from "./schedule.js";
import { useSport, useTeam } from "./data.js";
import { A, Crest, GameList, Line, Pick, Standings } from "./ui.jsx";
/* ============================================================
   A page per sport: the tables first, the latest results and what's coming
   beside them. And a page per team.
   ============================================================ */
const WITH_TABLE = ["football", "nfl", "nba", "f1", "golf"];

function Tables({ sport, hide, data, error }) {
  const [group, setGroup] = useState(null);
  if (hide) return <p className="none">The tables are hidden, because they give results away.</p>;
  if (!data && !error) return <p className="none" role="status">Loading the tables…</p>;
  if (!data?.groups.length) return <p className="none">The tables aren't available right now.</p>;
  const names = data.groups.map((g) => g.name);
  const chosen = data.groups.find((g) => g.name === group) || data.groups[0];
  return (
    <>
      <Pick label="Table" options={names} value={chosen.name} onPick={setGroup} />
      {chosen.tables.map((t) => (
        <section className="box" key={t.name} aria-label={t.name}>
          {/* The button above already says which one, unless there is more to say. */}
          {(names.length < 2 || chosen.tables.length > 1 || sport === "f1") && <h2>{t.name}</h2>}
          <Standings table={t} zones limit={t.rows.length > 24 && sport !== "f1" ? 10 : undefined}
            first={{ golf: "Player", f1: chosen.name === "Drivers" ? "Driver" : "Constructor" }[sport]} />
        </section>
      ))}
    </>
  );
}

function Winners({ events, hide }) {
  const [n, setN] = useState(5);
  if (!events?.length) return null;
  return (
    <section>
      <h2>Latest winners</h2>
      {events.slice(0, n).map((e) => {
        const [first, ...rest] = e.top || [];
        return (
          <Line key={e.id} title={e.title}
            sub={hide || !first ? "Result hidden" : (
              <>{e.live ? "Leading: " : ""}<b className="inline">{first.name} {first.score}</b>
                {rest.map((t) => <span key={t.name}>{t.pos}. {t.name} {t.score}</span>)}</>
            )}
            right={dateSpan(localKey(Date.parse(e.start)), localKey(Date.parse(e.end)))} rightSub={e.live ? "On now" : ""} />
        );
      })}
      {events.length > n && <button className="link" onClick={() => setN(n + 10)}>Show more</button>}
    </section>
  );
}

const Calendar = ({ title, list }) => list.length > 0 && (
  <section>
    <h2>{title}</h2>
    {list.map((t) => <Line key={t.title + t.from} title={t.title} sub={t.sub} right={t.when} rightSub={t.right} />)}
  </section>
);

export function SportPage({ sport, hide, board, failed, now }) {
  const { data, error } = useSport(sport, hide);
  const games = (board?.games || []).filter((g) => g.sport === sport);
  const soon = (board?.soon || []).filter((s) => s.sport === sport && Date.parse(s.start) > now)
    .map((s) => ({ title: s.title, from: s.start, when: shortDate(localKey(Date.parse(s.start))) }));
  // Darts days without a time are in the calendar; the list is for sessions.
  const next = coming(games).filter((g) => sport !== "darts" || !g.tbc);
  const waiting = !board && (failed ? "The games didn't load. Trying again in a moment." : "Loading the games…");

  const live = <GameList title="On now" games={onNow(games)} step={20} />;
  const results = <GameList title="Latest results" games={sport === "golf" ? [] : played(games)} step={sport === "ufc" ? 4 : 6} />;
  const ahead = <GameList title="Coming up" games={next}
    empty={board && !soon.length ? "Nothing scheduled right now." : ""} />;

  return (
    <main className="in">
      <h1 className="title">{SPORTS[sport]}</h1>
      <div className="cols">
        <div>
          {WITH_TABLE.includes(sport) && <Tables sport={sport} hide={hide} data={data} error={error} />}
          {sport === "ufc" && <>{live}{results}</>}
          {sport === "darts" && <>{live}{ahead}</>}
          {waiting && !WITH_TABLE.includes(sport) && <p className="none" role="status">{waiting}</p>}
        </div>
        <aside>
          {waiting && WITH_TABLE.includes(sport) && <p className="none" role="status">{waiting}</p>}
          {sport !== "ufc" && sport !== "darts" && <>{live}{results}</>}
          {sport === "golf" && <Winners events={data?.events} hide={hide} />}
          {sport !== "darts" && ahead}
          {sport === "darts" && <Calendar title="Tournaments" list={tournaments(games, now).map((t) => ({ ...t, sub: t.venue, right: t.uk || "" }))} />}
          <Calendar title="Coming tournaments" list={soon} />
          {sport === "darts" && <p className="after"><a href="https://www.pdc.tv/" target="_blank" rel="noopener noreferrer">Results on pdc.tv</a></p>}
        </aside>
      </div>
    </main>
  );
}

/* ---------- a team ---------- */
const RESULT = { W: "Won", D: "Drew", L: "Lost" };

export function TeamPage({ sport, id, hide, board }) {
  const key = sport === "football" ? id : `${sport}-${id}`;
  const { data, error } = useTeam(sport, id, hide);
  const games = gamesOf(board?.games || [], key);
  const known = games[0] && (games[0].home.id === key ? games[0].home : games[0].away);
  const team = data || known;
  const last = form(games, key);

  if (!team) {
    return (
      <main className="in">
        <h1 className="title">{error === 404 ? "No such team" : "Team"}</h1>
        <div className="none">
          <p>{error === 404 ? "There is no team at this address." : error ? "The team isn't available right now." : "Loading…"}</p>
          <A to={`/${sport}`}>All of {SPORTS[sport]}</A>
        </div>
      </main>
    );
  }
  const facts = [data?.coach && `Coach: ${data.coach}`, data?.venue].filter(Boolean).join(" · ");
  return (
    <main className="in">
      <div className="club">
        <Crest team={team} big />
        <div>
          <h1 className="title">{team.name}</h1>
          {data?.standing.map((s) => <p key={s.place}><b>{s.place}</b> {s.line}</p>)}
          {facts && <p className="soft">{facts}</p>}
          {last.length > 0 && (
            <ol className="form" aria-label="Last five games, newest last">
              {last.map((f) => <li key={f.id} className={f.how} title={f.what}><span aria-hidden="true">{f.how}</span><span className="sr">{RESULT[f.how]}: {f.what}</span></li>)}
            </ol>
          )}
        </div>
      </div>
      <div className="cols">
        <div>
          {data?.stars?.length > 0 && (
            <section>
              <h2>Biggest stars</h2>
              {data.stars.map((p) => (
                <Line key={p.id} title={<>{p.name}{p.tag && <small className="tag">{p.tag}</small>}</>}
                  sub={<>{p.about}{p.honours.length > 0 && <span>{p.honours.join(", ")}</span>}</>}
                  right={p.avg ? `${p.avg[0]} points` : p.avg === null ? "Not played" : ""}
                  rightSub={p.avg ? `${p.avg[1]} rebounds, ${p.avg[2]} assists` : p.avg === null ? "this season" : ""} />
              ))}
              <p className="soft small">
                {[!data.hidden && "Averages per game this season.",
                  data.stars.some((p) => p.honours.some((h) => h.includes("All-NBA"))) && "All-NBA is the league's fifteen best players of a season.",
                ].filter(Boolean).join(" ")}
              </p>
            </section>
          )}
          <GameList title="On now" games={onNow(games)} />
          <GameList title="Coming up" games={coming(games)} step={5} empty={board ? "Nothing scheduled right now." : "Loading the games…"} />
          <GameList title="Latest results" games={played(games)} step={5} />
        </div>
        <aside>
          <section className="box">
            <h2>Squad</h2>
            {!data && !error && <p className="none" role="status">Loading…</p>}
            {(error || data?.squad.length === 0) && <p className="none">The squad isn't available right now.</p>}
            {data?.counted && data.squad.length > 0 && <p className="soft small">Appearances and goals are from the {data.counted} only.</p>}
            {data?.squad.map((g) => (
              <details key={g.name} open={sport !== "nfl"}>
                <summary>{g.name} <small>{g.rows.length}</small></summary>
                <Standings table={g} first="Player" />
              </details>
            ))}
          </section>
        </aside>
      </div>
    </main>
  );
}

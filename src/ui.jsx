import React, { Fragment, createContext, useContext, useState } from "react";
import { ukTv } from "./tv.js";
import { teamPath } from "./routes.js";
import {
  COMP_NAME, SPORTS, byDay, isMine, isMyTeam, nameOf, nightOf, shortDate, timeOf,
} from "./schedule.js";
/* ============================================================
   The pieces every page is made of: a link, a game, a list of games,
   a table.
   ============================================================ */

/* ---------- links ---------- */
export const Go = createContext(() => {});
// A real link, so it can be opened in a new tab, that doesn't reload the page.
export function A({ to, children, ...rest }) {
  const go = useContext(Go);
  const click = (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to);
  };
  return <a href={to} onClick={click} {...rest}>{children}</a>;
}

/* What every game on the page needs: the scores opened one by one, and which
   football clubs have a page (those in the two tables, not a cup opponent
   from the lower leagues). */
export const Games = createContext({ opened: {}, open: () => {}, clubs: new Set() });

export function TeamName({ team }) {
  const { clubs } = useContext(Games);
  const to = /^(nfl|nba)-/.test(team.id) || clubs.has(team.id) ? teamPath(team) : null;
  return to ? <A to={to} className="name">{team.name}</A> : <span className="name">{team.name}</span>;
}

/* ---------- small pieces ---------- */
// ESPN's crests are 500px files; its own resizer cuts them to size.
const small = (url, px) => (url.startsWith("https://a.espncdn.com/i/")
  ? `https://a.espncdn.com/combiner/i?img=${url.slice("https://a.espncdn.com".length)}&w=${px}&h=${px}`
  : url.includes("thesportsdb.com") ? `${url}/tiny` : url);

export function Crest({ team, big }) {
  const cls = big ? "crest crest--big" : "crest";
  if (!team.logo) return <span className={cls} />;
  return <img className={cls} src={small(team.logo, big ? 160 : 56)} alt="" loading={big ? "eager" : "lazy"} decoding="async" />;
}

export const ukOf = (g) => ukTv({ ...g, kickoff: Date.parse(g.start) });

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

export const Line = ({ title, sub, right, rightSub }) => (
  <div className="line">
    <span><b>{title}</b><small>{sub}</small></span>
    <span><b>{right}</b><small>{rightSub}</small></span>
  </div>
);

export const Pick = ({ label, options, value, onPick }) => options.length > 1 && (
  <div className="pick" role="group" aria-label={label}>
    {options.map((o) => <button key={o} aria-pressed={o === value} onClick={() => onPick(o)}>{o}</button>)}
  </div>
);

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

export function Game({ g: sent, quiet }) {
  const { opened, open } = useContext(Games);
  const g = opened[sent.id] || sent;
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
  const showMore = hasMore && (more ?? (!quiet && isMine(g) && g.goals.length > 0));

  const names = g.home && g.away ? (
    <>
      {[[g.home, lead > 0], [g.away, lead < 0]].map(([t, won], i) => (
        <div key={i} className={`team${won ? " won" : ""}${isMyTeam(t) ? " mine" : ""}`}>
          <Crest team={t} /><TeamName team={t} />
        </div>
      ))}
    </>
  ) : (
    <div className="solo"><b>{g.title}</b><span>{[g.round, g.venue].filter(Boolean).join(", ")}</span></div>
  );

  return (
    <article className={`game${g.state === "live" ? " live" : ""}${g.home ? "" : " game--solo"}`}>
      <When g={g} />
      <div className="who">{names}</div>
      {g.state === "off" ? <div className="off">Postponed or cancelled</div>
        : locked ? (
          <button className="show" onClick={() => open(g.id)}>
            {g.sport === "golf" ? "Show tee times" : g.home ? "Show score" : "Show result"}
          </button>
        ) : s ? (
          <div className="score">
            {[[s.h, s.pens?.h, lead < 0], [s.a, s.pens?.a, lead > 0]].map(([n, p, lost], i) => (
              <div key={i} className={lost ? "lost" : ""}>{p != null && <small>({p})</small>} {n}</div>
            ))}
          </div>
        ) : over ? <span /> : g.state === "live" ? <span /> : <Channels g={g} />}

      {(g.state === "live" || (over && locked && !quiet)) && <div className="note"><Channels g={g} line /></div>}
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

/* Games over many days, under a date each, with the football competition or
   the NFL week beside it when they all share one. */
const partOf = (g) => (g.sport === "football" ? COMP_NAME[g.comp] : g.sport === "nfl" ? g.round : "");
const shared = (games) => (games.every((g) => partOf(g) === partOf(games[0])) ? partOf(games[0]) : "");

export function GameList({ title, games, step = 6, empty }) {
  const [n, setN] = useState(step);
  if (!games.length && !empty) return null;
  return (
    <section className="box">
      <h2>{title}</h2>
      {!games.length && <p className="none">{empty}</p>}
      {byDay(games.slice(0, n)).map((d) => (
        <Fragment key={d.key}>
          <h3>{shortDate(d.key)}{shared(d.games) && <small>{shared(d.games)}</small>}</h3>
          {d.games.map((g) => <Game key={g.id} g={g} quiet />)}
        </Fragment>
      ))}
      {games.length > n && <button className="link" onClick={() => setN(n + 2 * step)}>Show more</button>}
    </section>
  );
}

/* ---------- a table ---------- */
export function Standings({ table, limit, zones, first = "Team" }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(null);
  const { columns, rows } = table;
  const cut = limit && rows.length > limit + 1;
  // The top of it, and yours if it isn't there.
  const shown = all || !cut ? rows : rows.filter((r, i) => i < limit || isMyTeam(r));
  const cell = (i) => (columns[i].opt ? "opt" : undefined);
  return (
    <>
      <table>
        <thead><tr><th aria-label="Position" /><th>{first}</th>{columns.map((c, i) => <th key={c.h} className={cell(i)}>{c.h}</th>)}</tr></thead>
        <tbody>
          {shown.map((r, i) => (
            <Fragment key={r.id}>
              {zones && r.zone !== (shown[i - 1]?.zone ?? "") && (
                <tr className="zone"><td colSpan={columns.length + 2}>{r.zone}</td></tr>
              )}
              <tr className={isMyTeam(r) ? "mine" : ""}>
                <td>{r.rank}</td>
                <td>
                  {r.logo && <Crest team={r} />}
                  {r.detail?.length ? (
                    <button className="open" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{r.name}</button>
                  ) : first === "Team" ? <TeamName team={r} /> : r.name}
                  {r.tag && <small className="tag">{r.tag}</small>}
                </td>
                {r.cells.map((c, k) => <td key={k} className={cell(k)}>{c}</td>)}
              </tr>
              {open === r.id && (
                <tr className="detail"><td colSpan={columns.length + 2}>
                  {r.detail.map(([race, pts]) => <span key={race} className="place"><i>{race}</i> {pts}</span>)}
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      {cut && <button className="link" onClick={() => setAll(!all)}>{all ? "Show less" : "Full table"}</button>}
    </>
  );
}

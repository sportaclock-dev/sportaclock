/* ============================================================
   The addresses of the site. Used by the page and by the server.

     /                        today
     /football                a sport
     /football/liverpool-364  a team; only the number at the end counts
   ============================================================ */
export const SPORTS = { football: "Football", nfl: "NFL", nba: "NBA", ufc: "UFC", darts: "Darts", f1: "Formula 1", golf: "Golf" };
export const SPORT_IDS = Object.keys(SPORTS);
export const TEAM_SPORTS = ["football", "nfl", "nba"];

export function parseRoute(path) {
  const [sport, team, ...rest] = path.replace(/^\/|\/$/g, "").split("/");
  if (!sport && !team) return { page: "today" };
  if (!SPORT_IDS.includes(sport) || rest.length) return { page: "unknown" };
  if (!team) return { page: "sport", sport };
  const id = /^[a-z0-9-]{1,60}-(\d{1,8})$/.exec(team)?.[1];
  return id && TEAM_SPORTS.includes(sport) ? { page: "team", sport, id } : { page: "unknown" };
}

// Letters that don't come apart into a plain one and an accent.
const PLAIN = { ø: "o", æ: "ae", ð: "d", þ: "th", ß: "ss", đ: "d", ł: "l" };
const slug = (s) => s.toLowerCase().replace(/[øæðþßđł]/g, (c) => PLAIN[c]).normalize("NFD")
  .replace(/[^a-z0-9\s/-]/g, "").replace(/[\s/-]+/g, "-").replace(/^-|-$/g, "") || "team";

// Team ids are "364" in football and "nfl-21", "nba-13" in the other two.
export function teamPath(team) {
  const [, us, id] = /^(?:(nfl|nba)-)?(\d+)$/.exec(team.id) || [];
  return id ? `/${us || "football"}/${slug(team.name)}-${id}` : null;
}

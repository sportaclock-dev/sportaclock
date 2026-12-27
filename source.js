import { espnTry } from "./espn.js";
/* ============================================================
   source.js — fetching from ESPN and remembering the answer.
   Shared by board.js (the games) and sports.js (tables and teams).

   An expired value is still served while its replacement is fetched, so no
   visitor waits for a season sweep. `fresh` is for what must not lag: a
   match being played.
   ============================================================ */
const SITE = "https://site.api.espn.com/apis/site/v2/sports";
export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;

export const store = new Map();
const FAIL_WAIT = 2 * MIN; // a refusal is remembered, or every visitor retries it

export async function cached(key, ttl, load, { fresh = false } = {}) {
  const hit = store.get(key) || {};
  const now = Date.now();
  const usable = hit.value !== undefined;
  if (usable && now - hit.at < ttl) return hit.value;
  if (hit.pending) return usable && !fresh ? hit.value : hit.pending;
  if (hit.failedAt && now - hit.failedAt < FAIL_WAIT) return hit.value ?? null;
  const pending = load().then(
    (value) => { store.set(key, { at: Date.now(), value }); return value; },
    (err) => {
      console.error(`[source] ${key}: ${err.message}`);
      store.set(key, { at: hit.at, value: hit.value, failedAt: Date.now() });
      return hit.value ?? null;
    },
  );
  store.set(key, { ...hit, pending });
  return usable && !fresh ? hit.value : pending;
}

// For the sources that keep their own cache and answer null when they have
// nothing: a null must count as a failure here, not as an empty season.
export const orThrow = (load) => async () => {
  const v = await load();
  if (!v) throw new Error("no data");
  return v;
};

export async function espn(path) {
  const r = await espnTry(path.startsWith("http") ? path : `${SITE}/${path}`);
  if (!r.ok) throw new Error(r.note || `ESPN ${r.status}`);
  return r.data;
}

export const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

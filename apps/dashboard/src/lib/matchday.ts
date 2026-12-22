/** R2 matchday: typed loader for src/data/matchday.json (kit numbers, club, last and next match per player) plus the
 * display text the Squad sheet, card detail and share card use. The file is data the coordinator replaces, keyed by
 * Card.player exactly; nothing here trusts it: every field is coerced, unknown or invalid fields become null and a
 * missing player is simply null. Nothing is ever filled in or guessed. No dependencies, so node --test runs it directly. */

export type MatchdayLast = { date: string; opponent: string; competition: string | null; minutes: number | null; goals: number | null; assists: number | null };
export type MatchdayNext = { date: string; kickoffET: string | null; opponent: string; competition: string | null; home: boolean | null };
export type MatchdayPlayer = {
  club: string | null; kitNumber: number | null; status: string | null;
  last: MatchdayLast | null; next: MatchdayNext | null;
  /** https only. */
  source: string | null;
};
export type Matchday = { updated: string | null; players: Record<string, MatchdayPlayer> };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const MAX_TEXT = 120;
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" && v.trim().length <= MAX_TEXT ? v.trim() : null);
/** A whole number in [lo, hi], given as a number (not a string, not a float), else null. */
const int = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A real calendar day written YYYY-MM-DD. */
export function isIsoDay(v: unknown): v is string {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  if (!m) return false;
  const y = +m[1]!, mo = +m[2]!, d = +m[3]!;
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d <= (mo === 2 && leap ? 29 : DAYS[mo - 1]!);
}
const httpsUrl = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  try { const u = new URL(v.trim()); return u.protocol === "https:" && !u.username && !u.password ? u.href : null; } catch { return null; }
};

function toLast(v: unknown): MatchdayLast | null {
  if (!isObj(v) || !isIsoDay(v.date)) return null;
  const opponent = text(v.opponent);
  if (!opponent) return null;
  return { date: v.date, opponent, competition: text(v.competition), minutes: int(v.minutes, 0, 150), goals: int(v.goals, 0, 20), assists: int(v.assists, 0, 20) };
}
function toNext(v: unknown): MatchdayNext | null {
  if (!isObj(v) || !isIsoDay(v.date)) return null;
  const opponent = text(v.opponent);
  if (!opponent) return null;
  return { date: v.date, kickoffET: text(v.kickoffET), opponent, competition: text(v.competition), home: typeof v.home === "boolean" ? v.home : null };
}
function toPlayer(v: unknown): MatchdayPlayer | null {
  if (!isObj(v)) return null;
  return { club: text(v.club), kitNumber: int(v.kitNumber, 1, 99), status: text(v.status), last: toLast(v.last), next: toNext(v.next), source: httpsUrl(v.source) };
}

/** Anything that is not the documented shape loads as an empty file. */
export function loadMatchday(raw: unknown): Matchday {
  if (!isObj(raw)) return { updated: null, players: {} };
  const entries: [string, MatchdayPlayer][] = [];
  if (isObj(raw.players)) {
    for (const [name, v] of Object.entries(raw.players)) {
      const p = toPlayer(v);
      if (p && name.trim() !== "" && name !== "__proto__") entries.push([name, p]);
    }
  }
  // Plain objects (they cross to client components); lookups go through matchdayFor, which checks own keys only.
  return { updated: isIsoDay(raw.updated) ? raw.updated : null, players: Object.fromEntries(entries) };
}

/** The player's entry: the key must equal Card.player exactly. No entry = null. */
export const matchdayFor = (md: Matchday, player: string | null | undefined): MatchdayPlayer | null =>
  typeof player === "string" && Object.prototype.hasOwnProperty.call(md.players, player) ? md.players[player]! : null;

/** Kit numbers by player, for the squad sheet. */
export const kitNumbers = (md: Matchday): Record<string, number> =>
  Object.fromEntries(Object.entries(md.players).flatMap(([name, p]) => (p.kitNumber !== null ? [[name, p.kitNumber]] : [])));

/** "Dec 20, 2026" */
export const fmtDay = (d: string): string => (isIsoDay(d) ? `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}, ${d.slice(0, 4)}` : d);
/** "Dec 20" */
export const fmtShort = (d: string): string => (isIsoDay(d) ? `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}` : d);
/** "Sun Dec 27" (the weekday of the calendar day itself, no time zone involved). */
export const fmtWeekday = (d: string): string =>
  isIsoDay(d) ? `${WEEKDAYS[new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay()]} ${fmtShort(d)}` : d;

export type MatchLine = { label: string; fixture: string; right: string | null; detail: string | null };
export type MatchdayView = { last: MatchLine | null; next: MatchLine | null; status: string | null; caption: string | null };

const dayNumber = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;
export const OLD_MATCH_DAYS = 60;
/** The last match's date: "Dec 20", or with its year ("Apr 14, 2026") when it is more than 60 days before the file's
 * `updated` day. With no `updated` day there is nothing to measure against, so the year is shown. */
export const fmtLastDay = (date: string, updated: string | null): string =>
  updated && isIsoDay(updated) && dayNumber(updated) - dayNumber(date) <= OLD_MATCH_DAYS ? fmtShort(date) : fmtDay(date);

/**
 * The chip that says in words what the big shirt number shows (the number itself is decoration, hidden from screen
 * readers). The file is keyed on the player, so it is his club and number today, not the club on the card: "Now:".
 * "Now: Synthetic Town · No. 9", "Now: Synthetic Town", "Now: No. 9"; neither = null (no chip).
 */
export function nowChip(p: Pick<MatchdayPlayer, "club" | "kitNumber"> | null): string | null {
  const parts = [p?.club || null, p && p.kitNumber !== null ? `No. ${p.kitNumber}` : null].filter(Boolean);
  return parts.length ? `Now: ${parts.join(" · ")}` : null;
}

/** The Matchday block's text, or null when the player has no last match, next match or status (then there is no block). */
export function matchdayView(p: MatchdayPlayer | null, updated: string | null): MatchdayView | null {
  if (!p || (!p.last && !p.next && !p.status)) return null;
  const comp = (c: string | null) => (c ? ` · ${c}` : "");
  const last: MatchLine | null = p.last && {
    label: `Last out · ${fmtLastDay(p.last.date, updated)}${comp(p.last.competition)}`,
    fixture: `v ${p.last.opponent}`,
    right: p.last.minutes === null ? null : `${p.last.minutes}'`,
    detail: [p.last.goals === null ? null : `${p.last.goals} G`, p.last.assists === null ? null : `${p.last.assists} A`].filter(Boolean).join(", ") || null,
  };
  const n = p.next;
  const next: MatchLine | null = n && {
    label: `Next · ${fmtWeekday(n.date)}${comp(n.competition)}`,
    fixture: p.club && n.home === true ? `${p.club} v ${n.opponent}` : p.club && n.home === false ? `${n.opponent} v ${p.club}` : `v ${n.opponent}`,
    right: n.kickoffET,
    detail: n.kickoffET ? "Kick-off in ET" : null,
  };
  let host: string | null = null;
  if (p.source) { try { host = new URL(p.source).hostname.replace(/^www\./, ""); } catch { host = null; } }
  const read = updated ? `read ${fmtDay(updated)}` : null;
  // "Fixtures from" only when a match is shown; a status-only entry (a retired player, say) names its source plainly.
  const fixtures = !!(last || next);
  const caption = host ? `${fixtures ? "Fixtures from" : "Source:"} ${host}${read ? `, ${read}` : ""}.`
    : read ? (fixtures ? `Fixtures ${read}.` : `Read ${fmtDay(updated!)}.`) : null;
  return { last, next, status: p.status, caption };
}

/** SC1 Scout map: typed loader for src/data/scout.json plus the pure helpers the page uses (ranking, top 5, city
 * markers, fly-to maths, display text). The file is data the coordinator replaces, so nothing here trusts it: every
 * field is coerced, only the documented fields are kept (a price field can never reach the page: CLAUDE.md "never
 * invent a price") and only http(s) links survive. No dependencies, so node --test runs it directly. */

export type ScoutCard = { set: string; season: string; cardNumber: string };
export type ScoutStats = { apps: number | null; starts: number | null; goals: number | null; assists: number | null; rating: number | null };
export type ScoutGame = {
  date: string; opponent: string; score: string;
  rating: number | null; minutes: number | null; goals: number | null; assists: number | null;
  highlightUrl: string | null;
};
export type ScoutLink = { label: string; url: string };
export type ScoutPlayer = {
  id: string;
  /** Position in the league by season rating (1 = best). Computed here, not read from the file. */
  rank: number;
  player: string; age: number | null;
  league: string; country: string;
  club: string; city: string;
  lat: number | null; lng: number | null;
  cards: ScoutCard[]; stats: ScoutStats; games: ScoutGame[]; ebay: ScoutLink[];
  sourceUrl: string | null;
};
export type ScoutLeague = { league: string; country: string; players: ScoutPlayer[] };
export type ScoutData = { updated: string | null; leagues: ScoutLeague[] };
/** One marker per club city; clubs that share a city share the marker. `playerIds` are best-rated first. */
export type ScoutMarker = { id: string; city: string; clubs: string[]; lat: number; lng: number; playerIds: string[] };

export const TOP_N = 5;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
/** A real number or null. Numeric strings count ("7.4"); "", null, NaN and booleans do not. */
const num = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};
const count = (v: unknown): number | null => { const n = num(v); return n === null || n < 0 ? null : n; };
const inRange = (n: number | null, lo: number, hi: number): number | null => (n !== null && n >= lo && n <= hi ? n : null);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** http(s) only: the file is data, so `javascript:` and friends never become an href. */
export function safeUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch { return null; }
}

/** An eBay button only ever points at eBay (ebay.com, ebay.co.uk, www.ebay.de, ebay.us ...). */
export function ebayUrl(v: unknown): string | null {
  const href = safeUrl(v);
  if (!href) return null;
  return /(^|\.)ebay\.[a-z]{2,3}(\.[a-z]{2})?$/.test(new URL(href).hostname.toLowerCase()) ? href : null;
}

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function loadCard(v: unknown): ScoutCard | null {
  if (!isObj(v)) return null;
  const c = { set: str(v.set), season: str(v.season), cardNumber: str(v.card_number) };
  return c.set || c.season || c.cardNumber ? c : null;
}

function loadGame(v: unknown): ScoutGame | null {
  if (!isObj(v)) return null;
  const g: ScoutGame = {
    date: str(v.date), opponent: str(v.opponent), score: str(v.score),
    rating: count(v.rating), minutes: count(v.minutes), goals: count(v.goals), assists: count(v.assists),
    highlightUrl: safeUrl(v.highlight_url),
  };
  return g.date || g.opponent ? g : null;
}

function loadLink(v: unknown): ScoutLink | null {
  if (!isObj(v)) return null;
  const url = ebayUrl(v.url);
  return url ? { label: str(v.label) || "eBay", url } : null;
}

/** Best season rating first; no rating goes last; ties keep the file's rank, then the name. */
export type Rankable = { player: string; stats: { rating: number | null }; fileRank?: number | null };
export function byRating(a: Rankable, b: Rankable): number {
  const ra = a.stats.rating, rb = b.stats.rating;
  if (ra !== rb) { if (ra === null) return 1; if (rb === null) return -1; return rb - ra; }
  const fa = a.fileRank ?? Infinity, fb = b.fileRank ?? Infinity;
  if (fa !== fb) return fa < fb ? -1 : 1;
  return a.player.localeCompare(b.player);
}

/** Reads the raw JSON (anything at all) into clean, ranked data. Never throws. */
export function loadScout(raw: unknown): ScoutData {
  const root = isObj(raw) ? raw : {};
  const updated = ISO_DAY.test(str(root.updated)) ? str(root.updated) : null;
  const seen = new Map<string, number>();
  const byLeague = new Map<string, ScoutLeague>(); // a league listed twice in the file is one league on the page
  for (const l of arr(root.leagues)) {
    if (!isObj(l)) continue;
    const league = str(l.league);
    if (!league) continue;
    const country = str(l.country);
    const players: (ScoutPlayer & { fileRank: number | null })[] = [];
    for (const p of arr(l.players)) {
      if (!isObj(p)) continue;
      const player = str(p.player);
      if (!player) continue;
      const s = isObj(p.stats) ? p.stats : {};
      const lat = inRange(num(p.lat), -90, 90), lng = inRange(num(p.lng), -180, 180);
      const base = slug(`${league}-${player}-${str(p.club)}`) || "player";
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      players.push({
        id: n === 1 ? base : `${base}-${n}`,
        rank: 0, fileRank: num(p.rank),
        player, age: inRange(num(p.age), 1, 99),
        league, country,
        club: str(p.club), city: str(p.city),
        lat: lat === null || lng === null ? null : lat, lng: lat === null || lng === null ? null : lng,
        cards: arr(p.cards).map(loadCard).filter((c): c is ScoutCard => c !== null),
        stats: { apps: count(s.apps), starts: count(s.starts), goals: count(s.goals), assists: count(s.assists), rating: count(s.rating) },
        games: arr(p.games).map(loadGame).filter((g): g is ScoutGame => g !== null).sort((a, b) => b.date.localeCompare(a.date)),
        ebay: arr(p.ebay).map(loadLink).filter((e): e is ScoutLink => e !== null),
        sourceUrl: safeUrl(p.source_url),
      });
    }
    const key = league.toLowerCase();
    const into = byLeague.get(key) ?? { league, country, players: [] };
    if (!into.country) into.country = country;
    into.players.push(...players);
    byLeague.set(key, into);
  }
  const leagues = [...byLeague.values()].map((l) => {
    const ranked = (l.players as (ScoutPlayer & { fileRank?: number | null })[]).slice().sort(byRating);
    return { ...l, players: ranked.map(({ fileRank: _drop, ...p }, i): ScoutPlayer => ({ ...p, country: l.country, rank: i + 1 })) };
  });
  return { updated, leagues };
}

export const topRookies = (league: ScoutLeague, n: number = TOP_N): ScoutPlayer[] => league.players.slice(0, Math.max(0, n));
export const allPlayers = (data: ScoutData): ScoutPlayer[] => data.leagues.flatMap((l) => l.players);
export const findPlayer = (data: ScoutData, id: string | null): ScoutPlayer | null => (id ? allPlayers(data).find((p) => p.id === id) ?? null : null);

/** One marker per club city. A rookie joins an existing marker when it is the same named city within a degree, or
 * within about 5 km whatever the name, so two clubs in one city never stack as two markers. Best-rated rookie first. */
export function clubMarkers(data: ScoutData): ScoutMarker[] {
  const out: ScoutMarker[] = [];
  const players = allPlayers(data).filter((p) => p.lat !== null && p.lng !== null).sort(byRating);
  for (const p of players) {
    const lat = p.lat!, lng = p.lng!, city = p.city.toLowerCase();
    const near = (m: ScoutMarker, deg: number) => Math.abs(m.lat - lat) <= deg && Math.abs(m.lng - lng) <= deg;
    let m = out.find((x) => near(x, 0.05) || (city !== "" && x.city.toLowerCase() === city && near(x, 1)));
    if (!m) { m = { id: `m-${slug(p.city) || "city"}-${Math.round(lat * 100)}-${Math.round(lng * 100)}`, city: p.city, clubs: [], lat, lng, playerIds: [] }; out.push(m); }
    if (!m.city) m.city = p.city;
    if (p.club && !m.clubs.includes(p.club)) m.clubs.push(p.club);
    m.playerIds.push(p.id);
  }
  return out;
}
export const markerOf = (markers: ScoutMarker[], playerId: string | null): ScoutMarker | null => (playerId ? markers.find((m) => m.playerIds.includes(playerId)) ?? null : null);

/* ---- Globe maths (degrees). The view is its centre [lng, lat] and a zoom factor (1 = whole globe). ---- */
export type GlobeView = { lng: number; lat: number; zoom: number };
export const HOME_ZOOM = 1;
export const CITY_ZOOM = 2.6;

const wrapLng = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;
const clampLat = (lat: number) => Math.max(-90, Math.min(90, lat));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** The view at progress t (0..1) of a flight. Turns the short way round, pulls back mid-flight on long hops, and lands
 * exactly on `to` at t = 1. */
export function flyFrame(from: GlobeView, to: GlobeView, t: number): GlobeView {
  if (t >= 1) return { lng: wrapLng(to.lng), lat: clampLat(to.lat), zoom: to.zoom };
  const k = ease(Math.max(0, t));
  const dLng = wrapLng(to.lng - from.lng);
  const far = Math.min(1, Math.hypot(dLng, to.lat - from.lat) / 90);
  const base = from.zoom + (to.zoom - from.zoom) * k;
  const dip = (Math.min(from.zoom, to.zoom) - HOME_ZOOM) * far * Math.sin(Math.PI * k);
  return { lng: wrapLng(from.lng + dLng * k), lat: clampLat(from.lat + (to.lat - from.lat) * k), zoom: Math.max(HOME_ZOOM, base - dip) };
}

/** Dragging by (dx, dy) pixels on a globe of `radius` pixels turns it with the finger. */
export function dragView(v: GlobeView, dx: number, dy: number, radius: number): GlobeView {
  const perPx = 180 / (Math.PI * Math.max(1, radius));
  return { lng: wrapLng(v.lng - dx * perPx), lat: clampLat(v.lat + dy * perPx), zoom: v.zoom };
}

/** Is this point on the half of the globe facing the viewer? */
export function facing(v: GlobeView, lat: number, lng: number): boolean {
  const r = Math.PI / 180;
  return Math.sin(v.lat * r) * Math.sin(lat * r) + Math.cos(v.lat * r) * Math.cos(lat * r) * Math.cos((lng - v.lng) * r) > 0.05;
}

/* ---- Display text. A missing value is a dash, never a zero. ---- */
export const DASH = "\u2014";
export const fmtCount = (n: number | null): string => (n === null ? DASH : String(Math.round(n)));
export const fmtRating = (n: number | null): string => (n === null ? DASH : n.toFixed(2).replace(/0$/, ""));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-08" -> "Nov 8, 2026"; anything else is shown as written. No Date object: no timezone drift. */
export function fmtDay(d: string | null): string {
  if (!d) return DASH;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m || +m[2]! < 1 || +m[2]! > 12) return d;
  return `${MONTHS[+m[2]! - 1]} ${+m[3]!}, ${m[1]}`;
}
/** "1 G, 2 A"; a side that is unknown is left out; both unknown = dash. */
export function fmtGoalsAssists(g: number | null, a: number | null): string {
  const parts = [g === null ? null : `${Math.round(g)} G`, a === null ? null : `${Math.round(a)} A`].filter(Boolean);
  return parts.length ? parts.join(", ") : DASH;
}
export const cardLine = (c: ScoutCard): string => [c.season, c.set, c.cardNumber ? `#${c.cardNumber.replace(/^#/, "")}` : ""].filter(Boolean).join(" ");

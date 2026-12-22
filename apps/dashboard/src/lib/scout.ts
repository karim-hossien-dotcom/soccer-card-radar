/** Scout map (SC1, SC2): typed loader for src/data/scout.json plus the pure helpers the page uses (classes, ranking,
 * top 5, city markers, fly-to maths, display text). The file is data the coordinator replaces, so nothing here trusts
 * it: every field is coerced, only the documented fields are kept and only https links survive. The one price the page
 * may show is `market.gold50` (SC2): a sourced 90-day sold median the coordinator supplies, validated here; every other
 * price-like field is dropped (CLAUDE.md "never invent a price"). No dependencies, so node --test runs it directly. */

/** Year of a player's first rookie card: this season's sets, last season's, or the season before. */
export type ScoutClass = "rookie" | "second" | "third";
export const CLASSES: readonly ScoutClass[] = ["rookie", "second", "third"];
export type ClassFilter = "all" | ScoutClass;
export const CLASS_FILTERS: readonly ClassFilter[] = ["all", ...CLASSES];
export type MarketRead = "cheap" | "in_line" | "expensive";
/** 90-day eBay sold median of the player's raw gold /50 cards. `gold50` is null when there is no sale behind it. */
export type ScoutMarket = { gold50: number | null; n: number; asOf: string | null; read: MarketRead | null };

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
  /** Missing or unknown in the file = "rookie". */
  cls: ScoutClass;
  /** Position within his class in the league by season rating (1 = best). Computed here, not read from the file. */
  rank: number;
  player: string; age: number | null;
  league: string; country: string;
  club: string; city: string;
  lat: number | null; lng: number | null;
  cards: ScoutCard[]; stats: ScoutStats; games: ScoutGame[]; ebay: ScoutLink[];
  /** null = the file has no market for him (or nothing valid in it). */
  market: ScoutMarket | null;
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
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** A real calendar day written YYYY-MM-DD (so not 2026-02-31, not 2026-13-01). */
export function isIsoDay(v: unknown): v is string {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  if (!m) return false;
  const y = +m[1]!, mo = +m[2]!, d = +m[3]!;
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d <= (mo === 2 && leap ? 29 : DAYS[mo - 1]!);
}
/** Match ratings run 0 to 10; anything else in the file is not a rating. */
const rating = (v: unknown): number | null => inRange(num(v), 0, 10);

/** https only, no credentials: the file is data, so `javascript:`, plain http and user:pw@ never become an href. */
export function safeUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}

/** eBay's own sites, exactly (plus www.). Not a pattern: ebay.com.co, ebay.xyz and rover.ebay.com are not on it. */
const EBAY_SITES = ["ebay.com", "ebay.co.uk", "ebay.de", "ebay.fr", "ebay.it", "ebay.es", "ebay.ca", "ebay.com.au"];
export const EBAY_HOSTS: ReadonlySet<string> = new Set(EBAY_SITES.flatMap((h) => [h, `www.${h}`]));
/** An eBay button only ever points at an eBay site: https, a listed host, no credentials, no port. */
export function ebayUrl(v: unknown): string | null {
  const href = safeUrl(v);
  if (!href) return null;
  const u = new URL(href);
  return u.port === "" && EBAY_HOSTS.has(u.hostname.toLowerCase()) ? href : null;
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
    rating: rating(v.rating), minutes: count(v.minutes), goals: count(v.goals), assists: count(v.assists),
    highlightUrl: safeUrl(v.highlight_url),
  };
  return g.date || g.opponent ? g : null;
}

function loadLink(v: unknown): ScoutLink | null {
  if (!isObj(v)) return null;
  const url = ebayUrl(v.url);
  return url ? { label: str(v.label) || "eBay", url } : null;
}

const loadClass = (v: unknown): ScoutClass => { const c = str(v).toLowerCase(); return (CLASSES as readonly string[]).includes(c) ? (c as ScoutClass) : "rookie"; };

export const GOLD50_MAX = 100000;
export const MARKET_N_MAX = 10000;
/** The sold median must be dated no later than the file and at most this many days before it. */
export const MARKET_MAX_AGE_DAYS = 14;
const READS: readonly string[] = ["cheap", "in_line", "expensive"];
const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;
/** Keeps only gold50, n, asOf and read, each checked. A price is shown only when all of it stands up:
 *  - gold50 is a number above 0 and at most GOLD50_MAX (a number, not "18" or "$18");
 *  - n is a whole number of sales from 1 to MARKET_N_MAX (a median needs sales behind it);
 *  - asOf is a real day, not after the file's `updated` day and at most MARKET_MAX_AGE_DAYS before it (so a file with
 *    no valid `updated` shows no price: its freshness cannot be told).
 * Otherwise gold50 is null, and with no price there is no read. Anything else inside `market`, and a `market` that is
 * not an object, is dropped. */
export function loadMarket(v: unknown, updated: string | null): ScoutMarket | null {
  if (!isObj(v)) return null;
  const n = typeof v.n === "number" && Number.isInteger(v.n) && v.n >= 1 && v.n <= MARKET_N_MAX ? v.n : 0;
  const price = typeof v.gold50 === "number" && Number.isFinite(v.gold50) && v.gold50 > 0 && v.gold50 <= GOLD50_MAX ? v.gold50 : null;
  const asOf = isIsoDay(v.asOf) ? v.asOf : null;
  const age = asOf && isIsoDay(updated) ? dayNumber(updated) - dayNumber(asOf) : null;
  const fresh = age !== null && age >= 0 && age <= MARKET_MAX_AGE_DAYS;
  const gold50 = n > 0 && fresh ? price : null;
  const read = gold50 !== null && typeof v.read === "string" && READS.includes(v.read) ? (v.read as MarketRead) : null;
  return { gold50, n, asOf, read };
}

/** Newest game first. A date that is not a real YYYY-MM-DD day is kept as written and goes last, in file order. */
function byGameDate(a: ScoutGame, b: ScoutGame): number {
  const va = isIsoDay(a.date), vb = isIsoDay(b.date);
  if (va && vb) return b.date.localeCompare(a.date);
  return va ? -1 : vb ? 1 : 0;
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
  const updated = isIsoDay(str(root.updated)) ? str(root.updated) : null;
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
        cls: loadClass(p.class), rank: 0, fileRank: num(p.rank),
        player, age: inRange(num(p.age), 1, 99),
        league, country,
        club: str(p.club), city: str(p.city),
        lat: lat === null || lng === null ? null : lat, lng: lat === null || lng === null ? null : lng,
        cards: arr(p.cards).map(loadCard).filter((c): c is ScoutCard => c !== null),
        stats: { apps: count(s.apps), starts: count(s.starts), goals: count(s.goals), assists: count(s.assists), rating: rating(s.rating) },
        games: arr(p.games).map(loadGame).filter((g): g is ScoutGame => g !== null).sort(byGameDate),
        ebay: arr(p.ebay).map(loadLink).filter((e): e is ScoutLink => e !== null),
        market: loadMarket(p.market, updated),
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
    // Rookies, then second year, then third; inside a class by season rating, and the rank is the place in the class.
    const players = CLASSES.flatMap((cls) => (l.players as (ScoutPlayer & { fileRank?: number | null })[]).filter((p) => p.cls === cls).sort(byRating)
      .map(({ fileRank: _drop, ...p }, i): ScoutPlayer => ({ ...p, country: l.country, rank: i + 1 })));
    return { ...l, players };
  });
  return { updated, leagues };
}

/** A class's best `n` in a league, best first. */
export const classTop = (league: ScoutLeague, cls: ScoutClass, n: number = TOP_N): ScoutPlayer[] => league.players.filter((p) => p.cls === cls).slice(0, Math.max(0, n));
export const topRookies = (league: ScoutLeague, n: number = TOP_N): ScoutPlayer[] => classTop(league, "rookie", n);
/** What a league shows under a filter: one group for a picked class (empty = "none yet"), or with All one group per
 * class the league has. Each group is that class's top `n`. */
export function leagueGroups(league: ScoutLeague, filter: ClassFilter, n: number = TOP_N): { cls: ScoutClass; players: ScoutPlayer[] }[] {
  if (filter !== "all") return [{ cls: filter, players: classTop(league, filter, n) }];
  return CLASSES.map((cls) => ({ cls, players: classTop(league, cls, n) })).filter((g) => g.players.length > 0);
}
/** Every player the list shows under a filter. The globe shows these players' cities and no others. */
export const shownPlayers = (data: ScoutData, filter: ClassFilter, n: number = TOP_N): ScoutPlayer[] => data.leagues.flatMap((l) => leagueGroups(l, filter, n).flatMap((g) => g.players));
export const allPlayers = (data: ScoutData): ScoutPlayer[] => data.leagues.flatMap((l) => l.players);
export const findPlayer = (data: ScoutData, id: string | null): ScoutPlayer | null => (id ? allPlayers(data).find((p) => p.id === id) ?? null : null);

/** Same named city within this many km = same marker (a metro area, not the next town of the same name). */
export const SAME_CITY_KM = 30;
/** Any two points this close are the same marker whatever the city is called (overlapping dots cannot be clicked). */
export const SAME_SPOT_KM = 5;
const kmBetween = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** One marker per club city. A rookie joins the nearest marker that is the same named city within SAME_CITY_KM, or any
 * marker within SAME_SPOT_KM, so two clubs in one city never stack as two markers. Best-rated player first. `only`
 * limits the markers to those players (the ones the list shows under the class filter). */
export function clubMarkers(data: ScoutData, only?: readonly ScoutPlayer[]): ScoutMarker[] {
  const out: ScoutMarker[] = [];
  const players = (only ?? allPlayers(data)).filter((p) => p.lat !== null && p.lng !== null).sort(byRating);
  for (const p of players) {
    const lat = p.lat!, lng = p.lng!, city = p.city.toLowerCase();
    let m: ScoutMarker | undefined, best = Infinity;
    for (const x of out) {
      const km = kmBetween(lat, lng, x.lat, x.lng);
      const same = km <= SAME_SPOT_KM || (city !== "" && x.city.toLowerCase() === city && km <= SAME_CITY_KM);
      if (same && km < best) { m = x; best = km; }
    }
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

/** What a touch that has moved (dx, dy) pixels since it went down means. The globe sits in a page that scrolls, so a
 * finger must travel a little and mostly sideways before it spins the globe; a mostly vertical one is a page scroll and
 * never moves the globe. A mouse has no such conflict and spins at once. */
export const DRAG_SLOP_PX = 8;
export function dragIntent(dx: number, dy: number, touch: boolean): "wait" | "spin" | "scroll" {
  if (!touch) return "spin";
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) < DRAG_SLOP_PX) return "wait";
  return ax > ay * 1.5 ? "spin" : "scroll";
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
/** "2026-11-08" -> "Nov 8, 2026"; anything that is not a real day is shown as written. No Date object: no timezone drift. */
export function fmtDay(d: string | null): string {
  if (!d) return DASH;
  if (!isIsoDay(d)) return d;
  return `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}, ${d.slice(0, 4)}`;
}
/** "1 G, 2 A"; a side that is unknown is left out; both unknown = dash. */
export function fmtGoalsAssists(g: number | null, a: number | null): string {
  const parts = [g === null ? null : `${Math.round(g)} G`, a === null ? null : `${Math.round(a)} A`].filter(Boolean);
  return parts.length ? parts.join(", ") : DASH;
}
export const cardLine = (c: ScoutCard): string => [c.season, c.set, c.cardNumber ? `#${c.cardNumber.replace(/^#/, "")}` : ""].filter(Boolean).join(" ");

/* ---- Classes and the gold /50 market read (SC2) ---- */
export const FILTER_LABEL: Record<ClassFilter, string> = { all: "All", rookie: "Rookies", second: "2nd year", third: "3rd year" };
export const CLASS_TAG: Record<ScoutClass, string> = { rookie: "Rookie card", second: "2nd-year card", third: "3rd-year card" };
export const READ_LABEL: Record<MarketRead, string> = { cheap: "Cheap for his output", in_line: "Priced in", expensive: "Expensive for his output" };
export const READ_SHORT: Record<MarketRead, string> = { cheap: "Cheap", in_line: "Priced in", expensive: "Expensive" };
export const NO_MARKET = "No gold /50 sales found";
/** "$18", "$17.50", "$1,250": the number as supplied, never rounded to a different price. */
export function fmtUsd(n: number): string {
  const cents = Math.round(n * 100), whole = Math.floor(cents / 100), rest = cents % 100;
  return `$${String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}
/** "Gold /50 sold median, all sets: $18 (6 sales, 90 days to Dec 22, 2026)"; no price = "No gold /50 sales found".
 * "All sets": the median runs across every gold /50 of the player, so it is a scouting signal, not one card's value. */
export function marketLine(m: ScoutMarket | null): string {
  if (!m || m.gold50 === null || !m.asOf) return NO_MARKET;
  return `Gold /50 sold median, all sets: ${fmtUsd(m.gold50)} (${m.n} ${m.n === 1 ? "sale" : "sales"}, 90 days to ${fmtDay(m.asOf)})`;
}
export const MARKET_NOTE = "A rough market read across his gold /50 cards, not a value for one card.";
export const marketRead = (m: ScoutMarket | null): MarketRead | null => (m && m.gold50 !== null ? m.read : null);

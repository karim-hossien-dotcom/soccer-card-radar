/**
 * W1: shapes "WatchTarget" rows (written by the every-3-days watchlist job) for the Snipe tab. Pure: no IO, never throws
 * on a bad row. The page shows what the job wrote: nothing here prices a card, adds numbers up or derives a max bid.
 * The only things worked out here are the newest run, the grouping, display text and the time left.
 */
export type Tier = "high" | "mid" | "low";
export type PhotoVerdict = "pass" | "ask_seller" | "fail";
export type MaxRule = "psa9_floor" | "raw_80";
export type WatchTarget = {
  id: string; runAt: string; tier: Tier | null; rank: number | null; shown: boolean;
  ebayItemId: string; card: string; player: string | null;
  /** Only ever an https://www.ebay.com/itm/ link; anything else in the row becomes null and the card is shown unlinked. */
  url: string | null;
  currentBid: number | null; shipping: number | null; endsAt: string | null; kind: "auction" | "buy_it_now" | null;
  raw: number | null; rawN: number | null; psa9: number | null; psa9N: number | null; psa10: number | null; psa10N: number | null;
  valuesNote: string | null; popTotal: number | null; pop10: number | null; gemRate: number | null; gradingFee: number | null;
  maxAllIn: number | null; maxBid: number | null; maxRule: MaxRule | null; why: string | null;
  photoNotes: string | null; photoVerdict: PhotoVerdict | null;
};
export type WatchView = {
  /** Newest run in the rows, as an ISO string; null when there are no rows. */
  runAt: string | null;
  /** Listings in that run (top picks plus "also checked"). The header shows it, so a run split over two run times is visible. */
  count: number;
  tiers: { tier: Tier; label: string; targets: WatchTarget[] }[];
  also: WatchTarget[];
};

export const TIERS: [Tier, string][] = [["high", "High"], ["mid", "Mid"], ["low", "Low"]];
export const RUN_EVERY = "every 3 days";
/** A run older than this means the every-3-days job has missed at least one run. */
export const STALE_DAYS = 4;
export const RULE_LINE = "Max bid = the most you can pay and still not lose money at a PSA 9 (or 80% of raw when no PSA 9 has sold).";
export const EMPTY_TEXT = "No watchlist run yet.";
export const DASH = "—";

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
/** Postgres numerics arrive as strings. Null, empty, non-numeric and negative values are "not there". */
const num = (v: unknown) => {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const int = (v: unknown) => { const n = num(v); return n !== null && Number.isInteger(n) ? n : null; };
const oneOf = <T extends string>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : null);
const time = (v: unknown) => { const s = str(v); if (!s) return null; const t = Date.parse(s); return Number.isNaN(t) ? null : t; };
const iso = (v: unknown) => { const t = time(v); return t === null ? null : new Date(t).toISOString(); };

/** The one link the page renders: an eBay item page on https://www.ebay.com/itm/ (no other host, scheme, login or port). */
export function ebayItemUrl(v: unknown): string | null {
  const s = str(v);
  if (!s || !s.startsWith("https://www.ebay.com/itm/")) return null;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "https:" || u.hostname !== "www.ebay.com" || u.port || u.username || u.password) return null;
  if (!/^\/itm\/[^/]/.test(u.pathname)) return null;
  return u.href;
}

/** One row, or null when it cannot be shown at all (no run time, item id or card name). */
export function toTarget(v: unknown): WatchTarget | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  const runAt = iso(r.runAt), ebayItemId = str(r.ebayItemId) ?? (typeof r.ebayItemId === "number" ? String(r.ebayItemId) : null), card = str(r.card);
  if (!runAt || !ebayItemId || !card) return null;
  const gem = num(r.gemRate);
  return {
    id: str(r.id) ?? `${runAt}:${ebayItemId}`, runAt, tier: oneOf(r.tier, ["high", "mid", "low"] as const), rank: int(r.rank),
    shown: r.shown !== false, // the column defaults to true
    ebayItemId, card, player: str(r.player), url: ebayItemUrl(r.url),
    currentBid: num(r.currentBid), shipping: num(r.shipping), endsAt: iso(r.endsAt), kind: oneOf(r.kind, ["auction", "buy_it_now"] as const),
    raw: num(r.raw), rawN: int(r.rawN), psa9: num(r.psa9), psa9N: int(r.psa9N), psa10: num(r.psa10), psa10N: int(r.psa10N),
    valuesNote: str(r.valuesNote), popTotal: int(r.popTotal), pop10: int(r.pop10),
    gemRate: gem !== null && gem <= 1 ? gem : null, // a fraction (0.67); anything else is not shown rather than guessed at
    gradingFee: num(r.gradingFee), maxAllIn: num(r.maxAllIn), maxBid: num(r.maxBid), maxRule: oneOf(r.maxRule, ["psa9_floor", "raw_80"] as const),
    why: str(r.why), photoNotes: str(r.photoNotes), photoVerdict: oneOf(r.photoVerdict, ["pass", "ask_seller", "fail"] as const),
  };
}

const byRank = (a: WatchTarget, b: WatchTarget) =>
  (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.card.localeCompare(b.card) || a.ebayItemId.localeCompare(b.ebayItemId);

/**
 * Newest run only, matched exactly: the job stamps ONE "runAt" on every row of a run and inserts the run in one
 * statement, so a row with any other time is another run. Top picks (shown) go to their tier, by rank (no rank last). Everything else from that run is
 * "Also checked", including a top pick the job gave no tier, so no row the job wrote goes missing from the page.
 */
export function buildWatch(rows: unknown): WatchView {
  const all = (Array.isArray(rows) ? rows : []).map(toTarget).filter((t): t is WatchTarget => t !== null);
  if (!all.length) return { runAt: null, count: 0, tiers: TIERS.map(([tier, label]) => ({ tier, label, targets: [] })), also: [] };
  const newest = Math.max(...all.map((t) => Date.parse(t.runAt)));
  const seen = new Set<string>();
  const run = all.filter((t) => Date.parse(t.runAt) === newest && !seen.has(t.ebayItemId) && !!seen.add(t.ebayItemId));
  const top = run.filter((t) => t.shown && t.tier);
  return {
    runAt: new Date(newest).toISOString(),
    count: run.length,
    tiers: TIERS.map(([tier, label]) => ({ tier, label, targets: top.filter((t) => t.tier === tier).sort(byRank) })),
    also: run.filter((t) => !t.shown || !t.tier).sort(byRank),
  };
}

/** $12.50, $40, $1,250. Null = the caller's fallback text. */
export const usd = (n: number | null, none = DASH) =>
  n === null ? none : `$${n.toLocaleString("en-US", Number.isInteger(n) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "Checked Dec 22": the day of the run where Karim is (the job runs on his computer, Eastern time). */
export const fmtRunDay = (runAt: string | null) => {
  const t = time(runAt);
  return t === null ? null : new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
};

export const isStale = (runAt: string | null, now: number) => { const t = time(runAt); return t !== null && now - t > STALE_DAYS * 86_400_000; };

/** Header line: "Checked Dec 22, 10 listings. Runs every 3 days." or, when the job has missed a run,
 * "Last checked Dec 22, 10 listings; the every-3-days check has not run since." Null without a run. */
export function runLine(v: Pick<WatchView, "runAt" | "count">, now: number): string | null {
  const day = fmtRunDay(v.runAt);
  if (!day) return null;
  const n = `${v.count} listing${v.count === 1 ? "" : "s"}`;
  return isStale(v.runAt, now) ? `Last checked ${day}, ${n}; the every-3-days check has not run since.` : `Checked ${day}, ${n}. Runs ${RUN_EVERY}.`;
}

/** Time left to the end of the listing: "Ended" once past, null when the row has no end time. */
export function timeLeft(endsAt: string | null, now: number): string | null {
  const t = time(endsAt);
  if (t === null) return null;
  const m = Math.floor((t - now) / 60000);
  if (t <= now) return "Ended";
  if (m < 1) return "under 1m left";
  if (m < 60) return `${m}m left`;
  if (m < 2880) return `${Math.floor(m / 60)}h ${m % 60}m left`;
  return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h left`;
}
const ET_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const ET_CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
/** P17: urgency in words. "Ends today 2:04 PM ET" / "Ends tomorrow 9:15 AM ET" for a listing still running that ends
 * on today's or tomorrow's Eastern calendar day; null otherwise (ended, later, or no end time). */
export function endsWords(endsAt: string | null, now: number): string | null {
  const t = time(endsAt);
  if (t === null || t <= now) return null;
  const day = ET_DAY.format(new Date(t));
  const word = day === ET_DAY.format(new Date(now)) ? "today" : day === ET_DAY.format(new Date(now + 86_400_000)) ? "tomorrow" : null;
  return word && `Ends ${word} ${ET_CLOCK.format(new Date(t)).replace(/\s/g, " ")} ET`;
}
export const hasEnded = (endsAt: string | null, now: number) => { const t = time(endsAt); return t !== null && t <= now; };

/** "$12.50 + $4.99 shipping". The two are shown side by side, never added up. */
export function bidLine(t: Pick<WatchTarget, "currentBid" | "shipping" | "kind">): string {
  const label = t.kind === "buy_it_now" ? "Buy It Now" : "Bid";
  if (t.currentBid === null) return `${label} not recorded`;
  const ship = t.shipping === null ? "shipping not listed" : t.shipping === 0 ? "free shipping" : `${usd(t.shipping)} shipping`;
  return `${label} ${usd(t.currentBid)} + ${ship}`;
}

/** "$40 (6 sales)", "$40 (1 sale)", "$40" when the count is missing, "no sales" when there is no value. */
export function valueText(value: number | null, n: number | null): string {
  if (value === null) return "no sales";
  return n === null ? usd(value) : `${usd(value)} (${n} sale${n === 1 ? "" : "s"})`;
}

/** "137 of 206, 67% gem" (PSA 10s of all graded), or "pop not found". */
export function popText(t: Pick<WatchTarget, "popTotal" | "pop10" | "gemRate">): string {
  if (t.popTotal === null || t.pop10 === null) return "pop not found";
  return `${t.pop10.toLocaleString("en-US")} of ${t.popTotal.toLocaleString("en-US")}${t.gemRate === null ? "" : `, ${Math.round(t.gemRate * 100)}% gem`}`;
}

export const MAX_RULE_TEXT: Record<MaxRule, string> = { psa9_floor: "break-even at a PSA 9", raw_80: "80% of raw (no PSA 9 sold)" };
export const maxRuleText = (r: MaxRule | null) => (r ? MAX_RULE_TEXT[r] : null);

export const PHOTO_TEXT: Record<PhotoVerdict, string> = { pass: "Pass", ask_seller: "Ask seller for photos", fail: "Fails photo check" };
export const photoText = (v: PhotoVerdict | null) => (v ? PHOTO_TEXT[v] : "Photos not checked");

/**
 * V5 trade check (Karim, Dec 11 2026: "Make the six fixes"). Every VeriSwap pick, from any agent, goes through
 * `tradeCheck`; only a `pass` becomes a yes / no card for Karim (after the checker's offers mode). Pure functions,
 * no I/O; `now` is a parameter.
 *
 * Our side: each card at the newest ACCEPTED comp for its own grade (`tradeValue`): a 90-day median / single from a
 * sales source, or an `index_adjusted` / `grade_multiplier` estimate (card-comps rule, Dec 9 2026), all written within
 * 90 days; or an owner_set value (stands at any age). Card Ladder values (`cl_value`), `no_market`, workbook imports
 * and every other estimate are refused, so a slab with only those is never offered.
 * Their side: only VeriSwap targets (2017-18 Topps Chrome UCL, non-base, PSA 9 / 10) at our comp, never their ask.
 */

export const TRADE_WINDOW_DAYS = 90;
/** Sources whose `median` / `single` comps are real sales: same as comp-guard RAW_SALE_SOURCES (cardladder_manual is a typed CL value). */
export const TRADE_SALE_SOURCES = ["ebay", "ebay_sold", "cardladder", "cardladder_sales", "psa_apr"];
export const TRADE_ESTIMATE_METHODS = ["index_adjusted", "grade_multiplier"];
/** Approved owner values (Karim's yes), which stand at any age (same set as the Vault's vault-comp.ts). */
export const TRADE_OWNER_SOURCES = ["owner_set", "ratio_to_base"];
/** Graders valued as graded cards (CLAUDE.md); any other grader is valued and charged as raw. */
export const GRADED_GRADERS = ["psa", "bgs", "sgc", "cgc"];

export type TradeValueKind = "median" | "single" | "index_adjusted" | "grade_multiplier" | "owner_set";

export interface TradeComp {
  id?: number | string | null;
  grade: string; // CardComp.grade, e.g. "PSA 10", "raw"
  price: number | null;
  method: string;
  source: string;
  asOf: string; // YYYY-MM-DD
  sampleSize: number;
}

export type TradeValue =
  | { ok: true; price: number; kind: TradeValueKind; source: string; method: string; asOf: string; sampleSize: number; compId: number | string | null }
  | { ok: false; reason: string };

const lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const round2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86_400_000;

function daysBetween(fromIso: string, toIso: string): number {
  return Math.floor((Date.parse(toIso.slice(0, 10)) - Date.parse(fromIso.slice(0, 10))) / DAY);
}

/** Which accepted kind a comp is, or null when the trade check refuses it. Methods are free text; the prefix counts. */
export function tradeValueKind(source: string, method: string): TradeValueKind | null {
  const s = lc(source), m = lc(method);
  if (TRADE_OWNER_SOURCES.includes(s)) return "owner_set";
  if (s === "estimate") {
    for (const k of TRADE_ESTIMATE_METHODS) if (m === k || m.startsWith(`${k}:`) || m.startsWith(`${k} `)) return k as TradeValueKind;
    return null;
  }
  if (!TRADE_SALE_SOURCES.includes(s)) return null; // cardladder_value, no_market, workbook_import, ...
  if (m.startsWith("median")) return "median";
  if (m.startsWith("single")) return "single";
  return null;
}

/** The card's grade label as CardComp writes it: "PSA 10", "BGS 9.5", or "raw". */
export function gradeLabel(grader: string | null | undefined, grade: string | null | undefined): string {
  if (!grader || !grade || !GRADED_GRADERS.includes(lc(grader))) return "raw";
  return `${grader.trim()} ${grade.trim()}`;
}

/** Same-date order, as the Vault (vault-comp.ts tieRank): owner value, sale comp, index_adjusted, grade_multiplier. */
const TIE_RANK: Record<TradeValueKind, number> = { owner_set: 0, median: 1, single: 1, index_adjusted: 2, grade_multiplier: 3 };

/**
 * PC4 (Dec 9 2026): a grade_multiplier comp is ignored once the card has a comp built from real sales (median / single /
 * index_adjusted) in any graded grade dated on or after it. Same rule as vault-comp.ts isSupersededMultiplier.
 */
function supersededMultiplier(c: TradeComp, comps: TradeComp[]): boolean {
  return tradeValueKind(c.source, c.method) === "grade_multiplier" && comps.some((o) => {
    if (o === c || lc(o.grade) === "raw" || o.asOf < c.asOf) return false;
    const k = tradeValueKind(o.source, o.method);
    return k === "median" || k === "single" || k === "index_adjusted";
  });
}

/**
 * Newest accepted comp for the card's own grade, written within 90 days (owner values at any age). `comps` must be all
 * of the card's comps (every grade), so a superseded grade_multiplier is dropped.
 */
export function tradeValue(comps: TradeComp[], grade: string, now: string): TradeValue {
  const own = comps.filter((c) => lc(c.grade) === lc(grade));
  if (own.length === 0) return { ok: false, reason: `no value for ${grade}` };
  const accepted = own
    .map((c) => ({ c, kind: tradeValueKind(c.source, c.method) }))
    .filter(({ c, kind }) => kind !== null && typeof c.price === "number" && c.price > 0)
    .filter(({ c }) => daysBetween(c.asOf, now) >= 0) // a future-dated comp is refused
    .filter(({ c, kind }) => kind === "owner_set" || daysBetween(c.asOf, now) <= TRADE_WINDOW_DAYS)
    .filter(({ c }) => !supersededMultiplier(c, comps))
    .sort((a, b) => b.c.asOf.localeCompare(a.c.asOf) || TIE_RANK[a.kind!] - TIE_RANK[b.kind!]);
  if (accepted.length === 0) {
    const newest = [...own].sort((a, b) => b.asOf.localeCompare(a.asOf))[0];
    const kind = tradeValueKind(newest.source, newest.method);
    return {
      ok: false,
      reason: kind === null
        ? `newest ${grade} value is ${newest.source} / ${newest.method.split(":")[0]}, which the Dec 9 rule refuses`
        : `no accepted ${grade} value written in the last ${TRADE_WINDOW_DAYS} days`,
    };
  }
  const { c, kind } = accepted[0];
  return { ok: true, price: c.price as number, kind: kind as TradeValueKind, source: c.source, method: c.method, asOf: c.asOf, sampleSize: c.sampleSize, compId: c.id ?? null };
}

export interface TradeOurCard {
  id: string;
  name: string;
  grader: string | null;
  grade: string | null;
  status: string; // Card.status: graded | raw | at_grader | sold
  protected: boolean;
  committedTo: string | null;
  committedRef?: string | null;
  value: TradeValue;
}

export interface TradeTarget {
  id: string;
  name: string;
  grade: string; // "PSA 9" | "PSA 10"
  base: boolean;
  /** asOf = date of the newest kept sale behind the comp (VeriswapTarget.compAsOf), so the 90-day window is sale age. */
  comp: { price: number; sampleSize: number; asOf: string; source: string; confidence: "high" | "medium" | "low"; checked: boolean } | null;
}

export interface TradeTheirCard {
  listingId: string;
  title: string;
  grader: string | null;
  grade: string | null;
  ask: number;
  target: TradeTarget | null;
}

export interface TradeCounterparty {
  name: string;
  completedTrades: number | null;
  failedFollowThroughs: number | null;
}

export interface TradeInput {
  ours: TradeOurCard[];
  theirs: TradeTheirCard[];
  counterparty: TradeCounterparty;
  now: string;
  /** Their side is one bigger card for several of ours: we may offer up to 15% more value (else 10%). */
  tradeDown?: boolean;
  vaultToVault?: boolean;
  /** Inbound label; default the top of VeriSwap's $5-20 range. */
  labelUSD?: number;
  /** This offer's reference; a card committed to the same ref is not "committed elsewhere". */
  offerRef?: string | null;
  /** Card ids Karim approved for this deal although protected (his word, for a bigger card). */
  protectedApproved?: string[];
}

export interface TradeCheckRow { name: string; ok: boolean; detail: string }

export interface TradeCheckResult {
  verdict: "pass" | "fail";
  failures: string[];
  warnings: string[];
  checks: TradeCheckRow[];
  ourTotal: number;
  theirTotal: number;
  theirAskTotal: number;
  premiumPct: number | null; // ourTotal / theirTotal - 1
  feeUSD: number;
  labelUSD: number;
  netUSD: number; // theirTotal - ourTotal - fee - label
  netPct: number | null; // net / ourTotal
  shipBy: string;
  penaltyUSD: number;
}

export const FEE_GRADED = 0.025;
export const FEE_RAW = 0.032;
export const FEE_VAULT_TO_VAULT = 0.018;
export const MIN_SIDE_USD = 70;
export const MAX_PREMIUM = 0.10;
export const MAX_PREMIUM_TRADE_DOWN = 0.15;
export const SHIP_BUSINESS_DAYS = 2;

/** Date (YYYY-MM-DD) `n` business days (Mon-Fri) after `iso`. */
export function addBusinessDays(iso: string, n: number): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d.toISOString().slice(0, 10);
}

export function tradeCheck(input: TradeInput): TradeCheckResult {
  const checks: TradeCheckRow[] = [];
  const warnings: string[] = [];
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });
  const approved = new Set(input.protectedApproved ?? []);

  const unvalued = input.ours.filter((c) => !c.value.ok);
  add("Our cards have accepted values", input.ours.length > 0 && unvalued.length === 0,
    unvalued.length ? unvalued.map((c) => `${c.name}: ${(c.value as { reason: string }).reason}`).join("; ") : `${input.ours.length} card(s)`);

  const notInHand = input.ours.filter((c) => !["graded", "raw"].includes(lc(c.status)));
  add("Our cards are in hand", notInHand.length === 0, notInHand.map((c) => `${c.name}: ${c.status}`).join("; ") || "ok");

  const prot = input.ours.filter((c) => c.protected && !approved.has(c.id));
  add("No protected card", prot.length === 0, prot.map((c) => c.name).join("; ") || "ok");

  const committed = input.ours.filter((c) => c.committedTo && !(input.offerRef && c.committedRef === input.offerRef));
  add("No card promised elsewhere", committed.length === 0,
    committed.map((c) => `${c.name}: committed to ${c.committedTo}${c.committedRef ? ` (${c.committedRef})` : ""}`).join("; ") || "ok");

  const offTarget = input.theirs.filter((t) => !t.target);
  add("Their cards are VeriSwap targets", input.theirs.length > 0 && offTarget.length === 0,
    offTarget.map((t) => t.title).join("; ") || `${input.theirs.length} card(s)`);

  const badGrade = input.theirs.filter((t) => t.target && (
    t.target.base || !["psa 9", "psa 10"].includes(lc(t.target.grade)) || lc(gradeLabel(t.grader, t.grade)) !== lc(t.target.grade)));
  add("Their cards are non-base PSA 9 / 10 matching the target", badGrade.length === 0,
    badGrade.map((t) => `${t.title} (${gradeLabel(t.grader, t.grade)} vs ${t.target!.grade}${t.target!.base ? ", base" : ""})`).join("; ") || "ok");

  const unpriced = input.theirs.filter((t) => t.target && (!t.target.comp || t.target.comp.sampleSize < 1 || t.target.comp.price <= 0
    || daysBetween(t.target.comp.asOf, input.now) > TRADE_WINDOW_DAYS || daysBetween(t.target.comp.asOf, input.now) < 0));
  add("Their cards have a 90-day comp", unpriced.length === 0,
    unpriced.map((t) => `${t.target!.name} ${t.target!.grade}: ${t.target!.comp ? `comp from ${t.target!.comp.asOf}` : "no recent sale"}`).join("; ") || "ok");

  const ourTotal = round2(input.ours.reduce((s, c) => s + (c.value.ok ? c.value.price : 0), 0));
  const theirTotal = round2(input.theirs.reduce((s, t) => s + (t.target?.comp?.price ?? 0), 0));
  const theirAskTotal = round2(input.theirs.reduce((s, t) => s + t.ask, 0));

  add(`Each side at least $${MIN_SIDE_USD}`, ourTotal >= MIN_SIDE_USD && theirTotal >= MIN_SIDE_USD, `ours $${ourTotal}, theirs $${theirTotal}`);

  const limit = input.tradeDown ? MAX_PREMIUM_TRADE_DOWN : MAX_PREMIUM;
  const premiumPct = theirTotal > 0 ? round2((ourTotal / theirTotal - 1) * 100) / 100 : null;
  add(`We give at most ${Math.round(limit * 100)}% over their comps`, premiumPct !== null && premiumPct <= limit + 1e-9,
    premiumPct === null ? "their side has no comp" : `${Math.round(premiumPct * 1000) / 10}%`);

  const cp = input.counterparty;
  add("Counterparty has no failed follow-through", !(cp.failedFollowThroughs && cp.failedFollowThroughs > 0),
    cp.failedFollowThroughs ? `${cp.failedFollowThroughs} failed` : "none on record");
  if (!cp.completedTrades) warnings.push(`${cp.name} has no completed trades on record`);

  for (const c of input.ours) if (c.value.ok && c.value.kind !== "owner_set" && c.value.kind !== "grade_multiplier" && c.value.sampleSize < 3)
    warnings.push(`${c.name}: value from ${c.value.sampleSize} sale(s)`);
  for (const t of input.theirs) {
    const comp = t.target?.comp;
    if (!comp) continue;
    if (comp.confidence !== "high") warnings.push(`${t.target!.name} ${t.target!.grade}: ${comp.confidence} confidence (${comp.sampleSize} sale(s), ${comp.source})`);
    if (!comp.checked) warnings.push(`${t.target!.name} ${t.target!.grade}: comp not yet verified`);
    if (t.ask > comp.price * (1 + MAX_PREMIUM)) warnings.push(`${t.target!.name} ${t.target!.grade}: ask $${t.ask} is ${Math.round((t.ask / comp.price - 1) * 100)}% over our comp`);
  }

  const feeUSD = round2(input.ours.reduce((s, c) => {
    if (!c.value.ok) return s;
    const rate = input.vaultToVault ? FEE_VAULT_TO_VAULT : lc(gradeLabel(c.grader, c.grade)) === "raw" ? FEE_RAW : FEE_GRADED;
    return s + c.value.price * rate;
  }, 0));
  const labelUSD = input.vaultToVault ? 0 : input.labelUSD ?? 20;
  const netUSD = round2(theirTotal - ourTotal - feeUSD - labelUSD);
  const netPct = ourTotal > 0 ? round2(netUSD / ourTotal * 10000) / 10000 : null;

  const failures = checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
  return {
    verdict: failures.length === 0 ? "pass" : "fail",
    failures, warnings, checks, ourTotal, theirTotal, theirAskTotal, premiumPct, feeUSD, labelUSD, netUSD, netPct,
    shipBy: addBusinessDays(input.now, SHIP_BUSINESS_DAYS),
    penaltyUSD: round2(Math.max(200, 0.8 * ourTotal)),
  };
}

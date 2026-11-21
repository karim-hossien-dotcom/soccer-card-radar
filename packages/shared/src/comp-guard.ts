/**
 * comp-guard (PC1): the card-comps sale check and verifier rules as code. Every proposed CardComp is run through
 * this before insert; `ok: false` means it is not written. Pure functions, no I/O; `now` is a parameter.
 */

export interface GuardCard {
  item?: string | null;
  year?: string | number | null;
  set?: string | null;
  number?: string | null;
  parallel?: string | null;
  printRun?: number | null;
  isAuto?: boolean | null;
  grader?: string | null;
  grade?: string | null;
  status?: string | null;
  /** R3: autograph grade of a dual-graded auto slab (PSA 10 / auto 10 -> 10). Part of the card's identity. */
  autoGrade?: number | null;
}

export interface GuardProposed {
  grade: string;
  /** null only for source no_market (R3). */
  price: number | null;
  low?: number | null;
  high?: number | null;
  sampleSize: number;
  source: string;
  method: string;
  confidence?: number | null;
  /** R3: source cardladder_value only: the Card Ladder page and the date it was read (or both in method). */
  evidence?: { url?: string | null; date?: string | null } | null;
}

export interface GuardSale {
  date: string;
  price: number;
  title: string;
  source: string;
  url?: string | null;
  seller?: string | null;
  kept: boolean;
  rejectReason?: string | null;
  /** R3: a kept sale flagged outlier was checked against its photo: warning instead of error (needs outlierNote). */
  outlierChecked?: boolean | null;
  outlierNote?: string | null;
  /** R3 (Karim, Nov 20): a kept sale flagged only on title wording was checked against its photo (needs photoNote). */
  photoChecked?: boolean | null;
  photoNote?: string | null;
}

export interface GuardLedger {
  date: string;
  amount: number;
  kind: string;
}

/**
 * PC1b: an estimate's ratio / proxy input (grade_ratio, parallel_ratio, base_move, proxy ...). Its sales are of
 * another card or grade, so they are checked for auto status, grade label, lots, own sales and age only, never
 * against the target card's parallel, number or season. Only exact-card sales go in `sales`.
 */
export interface GuardSignal {
  kind: string;
  ratio?: number | null;
  grade?: string | null; // grade of the signal's sales, when it is a graded input
  sales: GuardSale[];
}

/** PC1b: the latest comp already stored for the same card and grade. */
export interface GuardPrevious {
  grade: string;
  price: number;
  date?: string | null;
}

export interface CompGuardInput {
  now: string | Date;
  card: GuardCard;
  proposed: GuardProposed;
  sales: GuardSale[];
  ledger?: GuardLedger[];
  ownSellerIds?: string[];
  signals?: GuardSignal[];
  previous?: GuardPrevious | null;
  /** Why the value moved more than VALUE_JUMP from `previous` (required then). */
  reason?: string | null;
}

export type GuardCode =
  | "input"
  | "grade_label"
  | "source_forbidden"
  | "no_evidence"
  | "n_mismatch"
  | "not_median"
  | "sale_age"
  | "parallel_word"
  | "auto_mismatch"
  | "grade_mismatch"
  | "lot"
  | "own_sale"
  | "thin"
  | "card"
  | "value_jump"
  | "method_forbidden"
  | "reject_reason_missing"
  | "reject_reason_on_kept"
  | "estimate_withdrawn"
  | "auto_grade_mismatch"
  | "outlier";

export interface GuardIssue {
  code: GuardCode | string;
  sale?: number; // index into input.sales, or into input.signals[signal].sales when `signal` is set
  signal?: number; // index into input.signals
  message: string;
}

export interface CompGuardResult {
  ok: boolean;
  errors: GuardIssue[];
  warnings: GuardIssue[];
}

/** Same pattern as the CardComp_grade_check constraint (migration 20261112c_comp_grade_check.sql). */
export const GRADE_LABEL_RE = /^(raw|(PSA|BGS|SGC|CGC) [0-9]{1,2}(\.[0-9])?)$/;
/** Sources that are not a median of market sales: they may have zero kept sales. */
export const NO_SALES_SOURCES = ["estimate", "owner_set", "ratio_to_base", "cardladder_value", "no_market"];
/** R3: the Card Ladder value of the exact card and grade (rule 2 of the Nov 19 2026 rules). */
export const CL_VALUE_SOURCE = "cardladder_value";
export const CL_VALUE_METHOD = "cl_value";
/** R3: no 90-day sale and no CL value. price is null; method is the reason. */
export const NO_MARKET_SOURCE = "no_market";
/** R3 outlier rule: a kept sale below a third or above three times the median of the other kept sales. */
export const OUTLIER_LOW = 1 / 3;
export const OUTLIER_HIGH = 3;
/** ...or under $10 when the others' median is $50 or more. */
export const OUTLIER_FLOOR = 10;
export const OUTLIER_FLOOR_MEDIAN = 50;
/** The outlier check needs at least this many other kept sales. */
export const OUTLIER_MIN_OTHERS = 3;
/** R3: title words that make any sale another card (reason card). */
export const NOT_A_CARD_WORDS = ["reprint", "rp", "custom", "digital", "read description"];
export const FORBIDDEN_SOURCES = ["workbook_import"];
export const MARKET_DAYS = 90;
export const ESTIMATE_MAX_DAYS = 730; // 24 months
export const OWN_PRICE_TOL = 0.01; // ±1%
export const VALUE_JUMP = 0.5; // a value more than 50% away from the previous comp needs a reason
/** Market comps are a median (one sale = single). Averages are never a value (skill: value = median). */
export const MARKET_METHODS = ["median", "single"];
export const FORBIDDEN_METHODS = ["mean", "average", "avg"];
const DAY_MS = 86_400_000;

/** Parallel / colour words (card-comps sale check 2). Multi-word phrases are matched as phrases, longest first. */
export const PARALLEL_WORDS = [
  "silver", "gold", "rose gold", "purple", "blue", "red", "green", "orange", "pink", "black", "white", "yellow",
  "teal", "aqua", "bronze", "platinum", "sapphire", "emerald", "ruby", "mojo", "tie dye", "zebra", "shimmer",
  "wave", "red wave", "blue wave", "lava", "multi color", "refractor", "x fractor", "xfractor", "superfractor",
  "prizm", "holo", "atomic", "speckle", "camo", "cracked ice", "disco", "hyper", "neon", "pulsar", "scope",
  "snakeskin", "velocity", "choice", "nebula", "galactic", "printing plate", "fotl", "geometric", "sparkle",
  // review(PC1): more parallel names seen on soccer checklists
  "vinyl", "copper", "lime", "magenta", "fuchsia", "sepia", "negative", "ice", "laser", "lazer", "logofractor",
  "glitter", "rainbow", "foil",
];
/**
 * review(PC1): phrases that hold a colour word but are not a parallel: club / national-team nicknames and grader
 * labels (BGS Black Label, SGC Gold Label). Removed from the title before the parallel check.
 */
export const NOT_PARALLEL_PHRASES = [
  "red bull", "red bulls", "red star", "red devils", "black stars", "black cats", "yellow submarine", "blue samurai",
  "black label", "gold label",
];
/** Spellings folded to one form before matching (title and card alike). */
const CANON: [RegExp, string][] = [
  [/\brefractors\b/g, "refractor"],
  [/\bprizms\b/g, "prizm"],
  [/\bmulti ?colou?r\b/g, "multi color"],
  [/\btie ?dye\b/g, "tie dye"],
  [/\bcolour\b/g, "color"],
];
const AUTO_WORDS = ["auto", "autos", "autograph", "autographs", "autographed", "signed", "signature", "signatures", "au", "rpa"];
// "rpa" = rookie patch auto: a patch auto, so it counts as a memorabilia word too (review(PC1)).
const MEM_WORDS = ["patch", "patches", "relic", "relics", "jersey", "jsy", "memorabilia", "rpa"];
const GRADERS = ["PSA", "BGS", "SGC", "CGC", "BECKETT", "TAG", "HGA", "GMA", "ISA", "CSG", "VGC", "KSA", "AGS"];

const norm = (s: unknown): string =>
  (typeof s === "string" || typeof s === "number" ? String(s) : "")
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const canon = (s: string): string => CANON.reduce((t, [re, to]) => t.replace(re, to), s);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasWord = (text: string, word: string) => new RegExp(`(^|[^a-z0-9])${esc(word)}([^a-z0-9]|$)`).test(text);
const toTime = (d: unknown): number => {
  if (d instanceof Date) return d.getTime();
  if (typeof d === "string" || typeof d === "number") return new Date(d).getTime();
  return NaN;
};
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}

interface SerialHit {
  num: string | null;
  den: number;
  hash: boolean; // written "#24/25": always a serial
}

function serialHits(title: string): SerialHit[] {
  const out: SerialHit[] = [];
  const re = /(#\s*)?(\d{1,4})?\s*\/\s*(\d{1,4})(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(title))) {
    const a = m[2];
    const b = m[3];
    if (a && /^(19|20)\d{2}$/.test(a) && (b.length === 2 || (b.length === 4 && Number(b) === Number(a) + 1))) continue; // 2024/25, 2024/2025
    out.push({ num: a ?? null, den: Number(b), hash: !!m[1] });
  }
  // review(PC1): "1 of 1", "07 of 10", "numbered to 25", "#'d to 99"
  const of = /(?:^|[^\w])(\d{1,4}) of (\d{1,4})(?!\d)/gi;
  while ((m = of.exec(title))) if (!/^(19|20)\d{2}$/.test(m[2])) out.push({ num: m[1], den: Number(m[2]), hash: false });
  const to = /(?:numbered|#'?d|serial(?:ly)? numbered)\s*(?:to|\/)\s*(\d{1,4})(?!\d)/gi;
  while ((m = to.exec(title))) out.push({ num: null, den: Number(m[1]), hash: false });
  return out;
}

/**
 * Denominators of serials in a title ("/50", "09/10", "#/99", "1 of 1", "numbered to 25"). A four-digit season
 * ("2024/25", "2024/2025") is not a serial; a two-digit one ("24/25") is treated as a serial (ambiguous -> reject)
 * unless compGuard finds it is the card's own season.
 */
export function serialsIn(title: string): number[] {
  return serialHits(title).map((h) => h.den);
}

/** Two-digit season pairs ("24/25") that can be this card's season: year "2024-25", "2025" or "2024". */
function cardSeasons(year: unknown): Set<string> {
  const out = new Set<string>();
  const ys = (String(year ?? "").match(/(19|20)\d{2}/g) ?? []).map(Number);
  const two = String(year ?? "").match(/(19|20)(\d{2})\s*[-/]\s*(\d{2})(?!\d)/);
  // review(PC1b): a season card ("2024-25") has exactly one season pair; "23/24" is not its season.
  if (two) return out.add(`${two[2]}/${two[3]}`);
  for (const y of ys) {
    const p = (n: number) => String(((n % 100) + 100) % 100).padStart(2, "0");
    out.add(`${p(y - 1)}/${p(y)}`);
    out.add(`${p(y)}/${p(y + 1)}`);
  }
  return out;
}

/** Parallel phrases in a text, longest first; a matched phrase is consumed so its words are not counted again. */
function parallelPhrases(text: string): Set<string> {
  const found = new Set<string>();
  let t = ` ${text} `;
  for (const p of [...PARALLEL_WORDS].sort((a, b) => b.split(" ").length - a.split(" ").length || b.length - a.length)) {
    const re = new RegExp(`(^|[^a-z0-9])${esc(p)}(?=[^a-z0-9]|$)`, "g");
    if (re.test(t)) {
      found.add(p);
      t = t.replace(re, "$1 ");
    }
  }
  return found;
}

/** Graders and grades shown in a title: [{grader, grade|null}]. Also flags Authentic/Altered. */
function gradesIn(title: string): { grader: string; grade: number | null }[] {
  const out: { grader: string; grade: number | null }[] = [];
  const re = new RegExp(
    `(^|[^A-Za-z0-9])(${GRADERS.join("|")})(?![A-Za-z])\\s*(?:(?:gem\\s*(?:mint|mt)|mint|mt|nm\\s*mt|pristine|black\\s*label)\\s*)?(\\d{1,2}(?:\\.\\d)?)?(?![\\d.])`,
    "gi",
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(title))) out.push({ grader: m[2].toUpperCase().replace("BECKETT", "BGS"), grade: m[3] ? Number(m[3]) : null });
  return out;
}

const AUTHENTIC_RE = /(^|[^a-z])(authentic|auth|altered)([^a-z]|$)/i;
/** review(PC1): PSA qualifier grades ("PSA 9 OC", "PSA 8 (ST)") are not the straight grade. Upper case only. */
const QUALIFIER_RE = /(^|[^A-Za-z0-9])(PSA|SGC|BGS|CGC)\s*\d{1,2}(?:\.\d)?\s*\(?(OC|ST|PD|OF|MK|MC)\)?(?![A-Za-z])/;

/** R3: "Auto 10", "AUTO 9", "Autograph 10", "Auto Grade 10", "Dual 10" (not "Auto 10/25": that is a serial). */
const AUTO_GRADE_WORD_RE = /((?:^|[^a-z0-9])(?:auto(?:graph)?|au|dual)\s*(?:grade\s*)?:?\s*)(\d{1,2}(?:\.\d)?)(?![\d.]|\s*\/)/gi;
/** R3: "PSA 10/10", "PSA 9 / 10", "BGS 9.5/10": slab grade / auto grade. */
const AUTO_GRADE_SLASH_RE = /((?:PSA|BGS|SGC|CGC)\s*(?:(?:gem\s*(?:mint|mt)|mint|mt)\s*)?\d{1,2}(?:\.\d)?)\s*\/\s*(\d{1,2}(?:\.\d)?)(?![\d.])/gi;

/**
 * R3: autograph grades a title shows, and the title with those numbers blanked so "PSA 10/10" is not read as serial /10
 * and "Auto 10" not as card #10. Only used for auto cards.
 */
export function autoGradesIn(title: string): { grades: number[]; text: string } {
  const grades: number[] = [];
  const text = title
    .replace(AUTO_GRADE_SLASH_RE, (_all, slab: string, g: string) => {
      grades.push(Number(g));
      return `${slab} `;
    })
    .replace(AUTO_GRADE_WORD_RE, (_all, pre: string, g: string) => {
      grades.push(Number(g));
      return `${pre} `;
    });
  return { grades: grades.filter((g) => g >= 1 && g <= 10), text };
}

/** Letter / digit groups of a card number: "R-1" -> ["r", "1"], "#4" -> ["4"], "TC-KM" -> ["tc", "km"]. */
function numberParts(n: unknown): string[] {
  return String(n ?? "").toLowerCase().match(/[a-z]+|\d+/g) ?? [];
}
const numberCore = (n: unknown) => numberParts(n).map((p) => (/^\d+$/.test(p) ? String(Number(p)) : p)).join("");

/**
 * Title with grades, serials and seasons blanked, so a bare card number is not found inside "PSA 10", "07/10",
 * "1 of 1" or "2024-25".
 */
function numberText(title: string): string {
  return title
    .toLowerCase()
    .replace(new RegExp(`(${GRADERS.join("|")})(?![a-z])\\s*(?:(?:gem\\s*(?:mint|mt)|mint|mt|nm\\s*mt|pristine|black\\s*label)\\s*)?\\d{1,2}(?:\\.\\d)?`, "gi"), " ")
    // review(PC1b): only digits written against the slash are the serial ("#7 /25" keeps card #7).
    .replace(/\d*\/\s*\d+/g, " ")
    .replace(/\d+ of \d+/g, " ")
    .replace(/(19|20)\d{2}\s*[-/]\s*\d{2,4}/g, " ")
    // review(PC1b): two-digit seasons ("24-25") are not card #24 / #25.
    .replace(/(^|[^\da-z#])(\d{2})-(\d{2})(?![\d/])/g, (all, pre, a, b) => ((Number(a) + 1) % 100 === Number(b) ? `${pre} ` : all))
    .replace(/(numbered|#'?d)\s*(to)?\s*\d+/g, " ");
}

/** "#nnn" / "#R-1" card numbers written in a title (with a digit; not "#24/25" serials, "#/99" or "#'d"). */
function hashNumbers(title: string): string[] {
  const out: string[] = [];
  // R3: "#59-1" is one number (was read as #59); "#154Cristiano" (number glued to the name) is #154.
  const re = /#\s*([a-z]{0,4}[-\s]?\d{1,4}(?:-\d{1,3}(?![\d/]))?(?:[a-z](?![a-z0-9]))?)(?![0-9])(?!\s*\/)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(title))) out.push(m[1]);
  return out;
}

/** Seasons / years a title shows: "2024-25", "2024/2025", "24-25" (hyphen only) as pairs, other 19xx/20xx as singles. */
function titleYears(title: string): { pairs: [number, number][]; singles: number[] } {
  const pairs: [number, number][] = [];
  const full = (y: string, base?: number) =>
    y.length === 4 ? Number(y) : base !== undefined ? Math.floor(base / 100) * 100 + Number(y) : 2000 + Number(y);
  let t = title.toLowerCase();
  t = t.replace(/(^|[^\d#/])((?:19|20)\d{2})\s*[-/]\s*(\d{2}|(?:19|20)\d{2})(?![\d/])/g, (all, pre, a, b) => {
    const A = Number(a);
    const B = full(b, A);
    if (B !== A + 1 && !(b.length === 2 && B % 100 === (A + 1) % 100)) return all;
    pairs.push([A, A + 1]);
    return `${pre} `;
  });
  t = t.replace(/(^|[^\d#/a-z])(\d{2})-(\d{2})(?![\d/])/g, (all, pre, a, b) => {
    if ((Number(a) + 1) % 100 !== Number(b)) return all;
    const A = full(a);
    pairs.push([A, A + 1]);
    return `${pre} `;
  });
  const singles = (t.match(/(?<![\d#/])(?:19|20)\d{2}(?!\d)/g) ?? []).map(Number);
  return { pairs, singles };
}

export function compGuard(input: CompGuardInput): CompGuardResult {
  const errors: GuardIssue[] = [];
  const warnings: GuardIssue[] = [];
  const done = () => ({ ok: errors.length === 0, errors, warnings });

  if (!input || typeof input !== "object") {
    errors.push({ code: "input", message: "no input" });
    return done();
  }
  const now = toTime(input.now);
  const { card, proposed } = input;
  if (!Number.isFinite(now)) errors.push({ code: "input", message: "now missing or not a date" });
  if (!card || typeof card !== "object") errors.push({ code: "input", message: "card missing" });
  if (!proposed || typeof proposed !== "object") errors.push({ code: "input", message: "proposed missing" });
  if (!Array.isArray(input.sales)) errors.push({ code: "input", message: "sales must be an array" });
  if (errors.length) return done();
  const source = String(proposed.source ?? "");
  const noMarket = source === NO_MARKET_SOURCE;
  if (noMarket) {
    if (proposed.price !== null && proposed.price !== undefined) errors.push({ code: "input", message: "no_market has no price (null)" });
  } else if (!isNum(proposed.price) || proposed.price <= 0) errors.push({ code: "input", message: "proposed.price must be a positive number" });

  const sales = input.sales;
  const ledger = Array.isArray(input.ledger) ? input.ledger : [];
  const ownIds = (Array.isArray(input.ownSellerIds) ? input.ownSellerIds : []).map((s) => norm(s)).filter(Boolean);
  const isEstimate = source === "estimate";
  const noSalesOk = NO_SALES_SOURCES.includes(source);
  const grade = typeof proposed.grade === "string" ? proposed.grade : "";

  // Proposal-level checks.
  if (!GRADE_LABEL_RE.test(grade)) {
    errors.push({ code: "grade_label", message: `grade "${grade}" is not raw or PSA/BGS/SGC/CGC + number` });
  }
  if (FORBIDDEN_SOURCES.includes(source)) {
    errors.push({ code: "source_forbidden", message: `source ${source} is never a new comp` });
  }
  // PC1b: value = median (skill). Market comps are median / single; estimates name their rule; no averages anywhere.
  const method = String(proposed.method ?? "");
  if (FORBIDDEN_METHODS.includes(method.toLowerCase())) {
    errors.push({ code: "method_forbidden", message: `method ${method} is not allowed (value = median)` });
  } else if (!noSalesOk && !MARKET_METHODS.includes(method)) {
    errors.push({ code: "method_forbidden", message: `method ${method || "(none)"} for source ${source || "(none)"}: market comps are median or single` });
  }
  // R3: a no_market row names its reason in method.
  if (noMarket && !method.trim()) errors.push({ code: "input", message: "no_market needs its reason in method" });
  // R3: the Card Ladder value of the exact card and grade: method cl_value, CL page + read date as evidence.
  if (source === CL_VALUE_SOURCE) {
    if (method.split(/\s/)[0] !== CL_VALUE_METHOD) {
      errors.push({ code: "method_forbidden", message: `method ${method || "(none)"} for source cardladder_value: use ${CL_VALUE_METHOD}` });
    }
    const ev = proposed.evidence && typeof proposed.evidence === "object" ? proposed.evidence : null;
    const url = (typeof ev?.url === "string" && ev.url.trim()) || (method.match(/https?:\/\/\S+/) ?? [])[0] || "";
    const date = (typeof ev?.date === "string" && ev.date.trim()) || (method.match(/\b\d{4}-\d{2}-\d{2}\b/) ?? [])[0] || "";
    if (!/^https:\/\/([a-z0-9-]+\.)*cardladder\.com\//i.test(url)) {
      errors.push({ code: "no_evidence", message: "cardladder_value needs the Card Ladder page URL (evidence.url or in method)" });
    }
    const dt = toTime(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(dt)) {
      errors.push({ code: "no_evidence", message: "cardladder_value needs the date the CL value was read (evidence.date or in method, YYYY-MM-DD)" });
    } else if (Number.isFinite(now) && dt - now > DAY_MS) {
      errors.push({ code: "no_evidence", message: `CL value read date ${date} is in the future` });
    }
    if (isNum(card.autoGrade)) {
      errors.push({ code: "auto_grade_mismatch", message: `card has auto grade ${card.autoGrade}: the CL cert value ignores the auto grade` });
    }
  }
  // PC1b value_jump: more than 50% from the previous comp of the same grade needs a reason.
  const prev = input.previous;
  if (prev && typeof prev === "object" && prev.grade === grade && isNum(prev.price) && prev.price > 0 && isNum(proposed.price)) {
    const move = (proposed.price - prev.price) / prev.price;
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (Math.abs(move) > VALUE_JUMP + 1e-9 && !reason) {
      errors.push({
        code: "value_jump",
        message: `price ${proposed.price} is ${Math.round(move * 100)}% from the previous ${grade} comp ${prev.price}; give a reason`,
      });
    }
  }

  // Kept / rejected bookkeeping (sales and signal sales alike).
  const bookkeep = (list: GuardSale[], at: (i: number) => Partial<GuardIssue>) => {
    const out: { i: number; s: GuardSale }[] = [];
    list.forEach((s, i) => {
      if (!s || typeof s !== "object") {
        errors.push({ code: "input", ...at(i), message: "sale is not an object" });
        return;
      }
      const reason = typeof s.rejectReason === "string" ? s.rejectReason.trim() : "";
      if (s.kept === true) {
        if (reason) errors.push({ code: "reject_reason_on_kept", ...at(i), message: "kept sale carries a rejectReason" });
        out.push({ i, s });
      } else if (!reason) {
        errors.push({ code: "reject_reason_missing", ...at(i), message: "rejected sale has no rejectReason" });
      }
    });
    return out;
  };
  const kept = bookkeep(sales, (i) => ({ sale: i }));

  if (!noSalesOk && kept.length === 0) {
    errors.push({ code: "no_evidence", message: `source ${source || "(none)"} needs kept sales; none given` });
  }
  if (!noSalesOk && proposed.sampleSize !== kept.length) {
    errors.push({ code: "n_mismatch", message: `sampleSize ${proposed.sampleSize} but ${kept.length} kept sales` });
  }
  // "single" is the median of one sale (review(PC1)).
  if ((proposed.method === "median" || proposed.method === "single") && kept.length) {
    const prices = kept.map((k) => k.s.price).filter(isNum);
    if (prices.length === kept.length) {
      const med = median(prices);
      if (!isNum(proposed.price) || Math.abs(proposed.price - med) > 0.01 + 1e-9) {
        errors.push({ code: "not_median", message: `price ${proposed.price} is not the median of kept sales (${med})` });
      }
    }
  }
  const noRange = proposed.low === null || proposed.low === undefined || proposed.high === null || proposed.high === undefined;
  if (proposed.sampleSize === 1 && noRange && isNum(proposed.confidence) && proposed.confidence > 2) {
    errors.push({ code: "thin", message: `one sale with no low/high cannot be confidence ${proposed.confidence}` });
  }

  const cardText = canon(norm([card.item, card.set, card.parallel].filter(Boolean).join(" ")));
  const cardPhrases = parallelPhrases(cardText);
  const ownParallel = parallelPhrases(canon(norm(card.parallel)));
  const seasons = cardSeasons(card.year);
  const cardHasMem = MEM_WORDS.some((w) => hasWord(cardText, w));
  const parallelText = norm(card.parallel);
  const isBase = !parallelText || parallelText === "base";
  const printRun = isNum(card.printRun) && card.printRun > 0 ? card.printRun : null;
  const gradeMatch = /^(PSA|BGS|SGC|CGC) ([0-9.]+)$/.exec(grade);
  const ageLimit = isEstimate ? ESTIMATE_MAX_DAYS : MARKET_DAYS;
  let newestKeptAge = Infinity;

  // PC1b card identity: number parts and the card's years / seasons.
  const numParts = numberParts(card.number);
  const numCore = numberCore(card.number);
  const numPat = numParts.map((p) => (/^\d+$/.test(p) ? `0*${Number(p)}` : esc(p))).join("[-\\s.]?");
  // R3: a "#" number glued to the player's name ("#154Cristiano") counts; a bare one still needs a boundary.
  const numRe = numParts.length
    ? new RegExp(`(^|[^a-z0-9])#?\\s*${numPat}(?![a-z0-9])|#\\s*${numPat}(?=[a-z]{2})`)
    : null;
  const yearStr = String(card.year ?? "");
  const cardYears = (yearStr.match(/(19|20)\d{2}/g) ?? []).map(Number);
  const seasonM = yearStr.match(/((?:19|20)\d{2})\s*[-/]\s*(\d{2,4})(?!\d)/);
  const okSingles = new Set<number>(cardYears);
  if (seasonM) okSingles.add(Number(seasonM[1]) + 1);
  // Years in the card's own item / set name ("World Cup 2022") are part of the name, not another season.
  for (const y of norm([card.item, card.set].filter(Boolean).join(" ")).match(/(19|20)\d{2}/g) ?? []) okSingles.add(Number(y));
  const pairOk = ([a, b]: [number, number]) => (seasonM ? a === Number(seasonM[1]) : okSingles.has(a) || okSingles.has(b));
  // review(PC1b, coordinator Nov 12 2026): a one-year card ("2019") also accepts the other year of its season ("2018"
  // or "2020" alone) only when the title also shows the card number and every word of the set; otherwise it rejects.
  const adjacentYears = !seasonM && cardYears.length === 1 ? new Set([cardYears[0] - 1, cardYears[0] + 1]) : new Set<number>();
  const setWords = canon(norm(card.set)).split(" ").filter((w) => w && !/^(19|20)\d{2}$/.test(w));

  const ownSaleCheck = (s: GuardSale, ts: number, at: Partial<GuardIssue>) => {
    if (s.seller && ownIds.includes(norm(s.seller))) {
      errors.push({ code: "own_sale", ...at, message: "seller is Karim's own account" });
    } else if (Number.isFinite(ts) && isNum(s.price)) {
      const hit = ledger.find((l) => {
        if (!l || (l.kind !== "purchase" && l.kind !== "sale") || !isNum(l.amount)) return false;
        const lt = toTime(l.date);
        if (!Number.isFinite(lt)) return false;
        // Same date: UTC calendar days may differ by one across time zones (ledger dates are date-only).
        const sameDate = Math.abs(Math.floor(lt / DAY_MS) - Math.floor(ts / DAY_MS)) <= 1;
        const amt = Math.abs(l.amount);
        return sameDate && Math.abs(s.price - amt) <= OWN_PRICE_TOL * amt;
      });
      if (hit) errors.push({ code: "own_sale", ...at, message: `same date and price as a ledger ${hit.kind}` });
    }
  };
  const lotCheck = (t: string, at: Partial<GuardIssue>) => {
    if (/(^|[^a-z0-9])(lot|lots|bundle)([^a-z0-9]|$)|(^|[^a-z0-9])x ?[2-9]([^0-9]|$)|(^|[^a-z0-9])[2-9]x([^a-z0-9]|$)|set of/.test(t)) {
      errors.push({ code: "lot", ...at, message: "title looks like a lot / multiple cards" });
    }
  };
  const autoCheck = (t: string, at: Partial<GuardIssue>) => {
    const autoInTitle = AUTO_WORDS.filter((w) => hasWord(t, w) && !hasWord(cardText, w));
    const memInTitle = MEM_WORDS.filter((w) => hasWord(t, w) && !hasWord(cardText, w));
    if (card.isAuto) {
      if (!AUTO_WORDS.some((w) => hasWord(t, w))) {
        errors.push({ code: "auto_mismatch", ...at, message: "card is an auto; title has no auto word" });
      } else if (!cardHasMem && memInTitle.length) {
        errors.push({ code: "auto_mismatch", ...at, message: `card is an on-card auto; title has ${memInTitle.join(", ")}` });
      } else if (cardHasMem && !MEM_WORDS.some((w) => hasWord(t, w))) {
        errors.push({ code: "auto_mismatch", ...at, message: "card is a patch auto; title has no patch/relic word" });
      }
    } else if (autoInTitle.length || memInTitle.length) {
      errors.push({ code: "auto_mismatch", ...at, message: `card is not an auto; title has ${[...new Set([...autoInTitle, ...memInTitle])].join(", ")}` });
    }
  };
  const ageCheck = (s: GuardSale, limit: number, at: Partial<GuardIssue>): number => {
    const ts = toTime(s.date);
    if (!Number.isFinite(ts)) {
      errors.push({ code: "input", ...at, message: "kept sale date is not a date" });
    } else if (Number.isFinite(now)) {
      const age = (now - ts) / DAY_MS;
      if (age < -1) errors.push({ code: "input", ...at, message: "kept sale date is in the future" });
      if (age > limit) {
        errors.push({ code: "sale_age", ...at, message: `kept sale is ${Math.floor(age)} days old (limit ${limit} for source ${source || "(none)"})` });
      }
    }
    return ts;
  };
  const cleanTitle = (title: string) =>
    NOT_PARALLEL_PHRASES.reduce((x, p) => x.replace(new RegExp(`(^|[^a-z0-9])${esc(p)}(?=[^a-z0-9]|$)`, "g"), "$1 "), canon(norm(title)));

  // Per kept sale (exact-card sales).
  // R3: errors that come only from title wording (missing card number, colour word, missing grade): a photo check can
  // clear them. A different grade in the title is never cleared (Karim, Nov 20 2026).
  const wording = new Set<GuardIssue>();
  const push = (issue: GuardIssue, isWording = false) => {
    errors.push(issue);
    if (isWording) wording.add(issue);
  };
  for (const { i, s } of kept) {
    const rawTitle = typeof s.title === "string" ? s.title : "";
    // R3: auto grades ("Auto 10", "PSA 10/10") are read first and blanked, so they are not serials or card numbers.
    const ag = card.isAuto ? autoGradesIn(rawTitle) : { grades: [], text: rawTitle };
    const title = ag.text;
    // Team names and grader labels that carry a colour word are not parallels.
    const t = cleanTitle(title);
    if (!isNum(s.price) || s.price <= 0) errors.push({ code: "input", sale: i, message: "kept sale price must be a positive number" });
    if (!title) errors.push({ code: "input", sale: i, message: "kept sale has no title" });
    if (!s.url) warnings.push({ code: "no_url", sale: i, message: "kept sale has no url" });

    // sale_age
    const ts = ageCheck(s, ageLimit, { sale: i });
    if (Number.isFinite(ts) && Number.isFinite(now)) newestKeptAge = Math.min(newestKeptAge, (now - ts) / DAY_MS);

    // card (PC1b identity): the card's number, no other "#nnn", no other season / year.
    if (title) {
      const numShown = !!numRe && numRe.test(numberText(title));
      if (numRe && !numShown) {
        push({ code: "card", sale: i, message: `title does not show card number ${card.number}` }, true);
      }
      const otherNums = numCore ? hashNumbers(title).filter((h) => numberCore(h) !== numCore) : [];
      if (otherNums.length) {
        errors.push({ code: "card", sale: i, message: `title shows #${otherNums.join(", #")} (card #${card.number})` });
      }
      if (cardYears.length) {
        const ty = titleYears(title);
        const titleText = canon(norm(title));
        const numberAndSet = numShown && !otherNums.length && setWords.length > 0 && setWords.every((w) => hasWord(titleText, w));
        const other = [
          ...ty.pairs.filter((p) => !pairOk(p)).map(([a, b]) => `${a}-${String(b).slice(2)}`),
          ...ty.singles.filter((y) => !okSingles.has(y) && !(numberAndSet && adjacentYears.has(y))).map(String),
        ];
        if (other.length) errors.push({ code: "card", sale: i, message: `title shows ${other.join(", ")} (card year ${yearStr})` });
      }
    }

    // parallel_word (phrases in the card's own item/set/parallel are allowed; "Gold" is not "Rose Gold")
    const titlePhrases = parallelPhrases(t);
    const words = [...titlePhrases].filter((p) => !cardPhrases.has(p));
    if (words.length) {
      push({
        code: "parallel_word",
        sale: i,
        message: `title has ${words.join(", ")} (card parallel: ${isBase ? "base" : card.parallel})`,
      }, true);
    }
    const hits = serialHits(title).filter((h) => h.den !== printRun);
    // "24/25" as the card's own season is the season, not a serial (a "#24/25" stays a serial).
    const serials = hits.filter((h) => h.hash || !h.num || h.num.length !== 2 || !seasons.has(`${h.num}/${String(h.den).padStart(2, "0")}`));
    if (serials.length) {
      errors.push({
        code: "parallel_word",
        sale: i,
        message: `title has serial /${serials.map((h) => h.den).join(", /")} (card print run: ${printRun ? `/${printRun}` : "none"})`,
      });
    }
    // A parallel card's sale with neither its parallel name nor its print run in the title: the photo must show it.
    if (!isBase && !words.length && ![...ownParallel].some((p) => titlePhrases.has(p)) && !(printRun && serialsIn(title).includes(printRun))) {
      warnings.push({ code: "parallel_unconfirmed", sale: i, message: `title shows neither ${card.parallel} nor its print run: check the photo` });
    }

    autoCheck(t, { sale: i });

    // grade_mismatch
    const shown = gradesIn(title);
    const authentic = AUTHENTIC_RE.test(title) && shown.length > 0;
    if (grade === "raw") {
      if (shown.length) errors.push({ code: "grade_mismatch", sale: i, message: `raw card; title shows ${shown.map((g) => g.grader + (g.grade ?? "")).join(", ")}` });
    } else if (gradeMatch) {
      const [, wantGrader, wantGradeStr] = gradeMatch;
      const wantGrade = Number(wantGradeStr);
      const other = shown.filter((g) => g.grader !== wantGrader || (g.grade !== null && g.grade !== wantGrade));
      const exact = shown.some((g) => g.grader === wantGrader && g.grade === wantGrade);
      const qualifier = QUALIFIER_RE.exec(title);
      if (other.length || authentic || qualifier) {
        const what = other.map((g) => `${g.grader} ${g.grade ?? ""}`.trim());
        if (authentic) what.push("Authentic/Altered");
        if (qualifier) what.push(`qualifier ${qualifier[3]}`);
        // Karim, Nov 20 2026: a different grade in the title is always rejected; a photo check never clears it.
        errors.push({ code: "grade_mismatch", sale: i, message: `proposed ${grade}; title shows ${what.join(", ")}` });
      } else if (!exact) {
        push({ code: "grade_mismatch", sale: i, message: `proposed ${grade}; title shows no grade` }, true);
      }
    }

    // R3 autograph grade: part of the card. A dual-graded auto's sale must show the same auto grade; a sale showing an
    // auto grade is another card when this auto slab has none.
    if (card.isAuto) {
      const want = isNum(card.autoGrade) ? card.autoGrade : null;
      if (want !== null && (!ag.grades.length || ag.grades.some((g) => g !== want))) {
        errors.push({
          code: "auto_grade_mismatch",
          sale: i,
          message: `card is auto ${want}; title shows ${ag.grades.length ? `auto ${ag.grades.join(", ")}` : "no auto grade"}`,
        });
      } else if (want === null && gradeMatch && ag.grades.length) {
        errors.push({ code: "auto_grade_mismatch", sale: i, message: `card has no auto grade; title shows auto ${ag.grades.join(", ")} (another card)` });
      }
    }

    // R3: reprints, customs, digital cards and "read description" listings are never the card.
    const titleWords = canon(norm(title));
    const notCard = NOT_A_CARD_WORDS.filter((w) => hasWord(titleWords, w) && !hasWord(cardText, w));
    if (notCard.length) errors.push({ code: "card", sale: i, message: `title has ${notCard.join(", ")}` });

    lotCheck(t, { sale: i });
    ownSaleCheck(s, ts, { sale: i });
  }

  // R3 title-wording exception (Karim, Nov 20 2026): a sale flagged only on title wording is kept when its photo was
  // checked (photoChecked + photoNote): those errors become warnings.
  for (const { i, s } of kept) {
    const note = typeof s.photoNote === "string" ? s.photoNote.trim() : "";
    if (s.photoChecked !== true || !note) continue;
    const mine = errors.filter((e) => e.sale === i && e.signal === undefined);
    if (!mine.length || !mine.every((e) => wording.has(e))) continue;
    for (const e of mine) {
      errors.splice(errors.indexOf(e), 1);
      warnings.push({ ...e, message: `${e.message} (photo checked: ${note})` });
    }
  }

  // R3 outlier, after all other checks: a kept sale far from the median of the other kept sales (fake or freak sale).
  const priced = kept.filter((k) => isNum(k.s.price) && k.s.price > 0);
  if (priced.length >= OUTLIER_MIN_OTHERS + 1) {
    for (const k of priced) {
      const m = median(priced.filter((o) => o !== k).map((o) => o.s.price));
      const p = k.s.price;
      if (!(p < m * OUTLIER_LOW || p > m * OUTLIER_HIGH || (p < OUTLIER_FLOOR && m >= OUTLIER_FLOOR_MEDIAN))) continue;
      const note = typeof k.s.outlierNote === "string" ? k.s.outlierNote.trim() : "";
      const issue = { code: "outlier", sale: k.i, message: `sale ${p} vs median ${m} of the other kept sales` };
      if (k.s.outlierChecked === true && note) warnings.push({ ...issue, message: `${issue.message} (checked: ${note})` });
      else errors.push(issue);
    }
  }

  // PC1b signals: ratio / proxy inputs of an estimate. Checked for auto status, grade label, lots, own sales and
  // age (24 months); not for the target's parallel, number or season (they are another card or grade by design).
  let signalKept = 0;
  if (input.signals !== undefined && input.signals !== null) {
    if (!Array.isArray(input.signals)) {
      errors.push({ code: "input", message: "signals must be an array" });
    } else if (input.signals.length && !noSalesOk) {
      errors.push({ code: "input", message: `signals are for estimates (source ${source || "(none)"}); a market comp uses exact-card sales only` });
    } else {
      input.signals.forEach((sig, j) => {
        if (!sig || typeof sig !== "object" || typeof sig.kind !== "string" || !sig.kind.trim() || !Array.isArray(sig.sales)) {
          errors.push({ code: "input", signal: j, message: "signal needs kind and a sales array" });
          return;
        }
        if (sig.kind === "purchase") {
          errors.push({ code: "input", signal: j, message: "purchase is not a value signal" });
          return;
        }
        if (sig.ratio !== undefined && sig.ratio !== null && (!isNum(sig.ratio) || sig.ratio <= 0)) {
          errors.push({ code: "input", signal: j, message: "signal ratio must be a positive number" });
        }
        if (sig.grade !== undefined && sig.grade !== null && !GRADE_LABEL_RE.test(String(sig.grade))) {
          errors.push({ code: "grade_label", signal: j, message: `signal grade "${sig.grade}" is not raw or PSA/BGS/SGC/CGC + number` });
        }
        for (const { i, s } of bookkeep(sig.sales, (i) => ({ signal: j, sale: i }))) {
          signalKept++;
          const at = { signal: j, sale: i };
          const title = typeof s.title === "string" ? s.title : "";
          if (!isNum(s.price) || s.price <= 0) errors.push({ code: "input", ...at, message: "kept sale price must be a positive number" });
          if (!title) errors.push({ code: "input", ...at, message: "kept sale has no title" });
          if (!s.url) warnings.push({ code: "no_url", ...at, message: "kept sale has no url" });
          const ts = ageCheck(s, ESTIMATE_MAX_DAYS, at);
          autoCheck(cleanTitle(title), at);
          // grade label: a slab shown as Authentic / Altered or with a qualifier is not a gradeable label.
          const shown = gradesIn(title);
          const qualifier = QUALIFIER_RE.exec(title);
          if ((AUTHENTIC_RE.test(title) && shown.length > 0) || qualifier) {
            errors.push({ code: "grade_label", ...at, message: `title shows ${qualifier ? `qualifier ${qualifier[3]}` : "Authentic/Altered"}` });
          }
          lotCheck(cleanTitle(title), at);
          ownSaleCheck(s, ts, at);
        }
      });
    }
  }

  if (isEstimate && kept.length && newestKeptAge > 365) {
    warnings.push({ code: "no_market_12m", message: "newest kept sale is older than 12 months: confidence 1, report 'no market in 12 months'" });
  }
  if (!ownIds.length && !ledger.length && (kept.length || signalKept)) {
    warnings.push({ code: "own_check_empty", message: "no ownSellerIds and no ledger: own-sale check had nothing to compare" });
  }
  return done();
}

/** For the CLI: JSON with ISO dates. `now` is required (no clock default: the rules depend on it). */
export function compGuardFromJson(json: unknown): CompGuardResult {
  return compGuard(json as CompGuardInput);
}

/** Karim, Nov 19 2026: a value is the 90-day median or the Card Ladder value; no new estimate comps. */
export const WITHDRAWN_SOURCES = ["estimate"];

/** What the CLI (and every job) runs: compGuard plus the Nov 19 2026 rule that refuses new estimate comps. */
export function compGuardPolicy(json: unknown): CompGuardResult {
  const r = compGuardFromJson(json);
  const source = String((json as CompGuardInput | null)?.proposed?.source ?? "");
  if (!WITHDRAWN_SOURCES.includes(source)) return r;
  const issue: GuardIssue = { code: "estimate_withdrawn", message: "estimates are withdrawn (Nov 19 2026): use the 90-day median or the Card Ladder value, else no value" };
  return { ...r, ok: false, errors: [...r.errors, issue] };
}

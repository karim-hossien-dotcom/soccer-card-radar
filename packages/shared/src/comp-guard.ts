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
  /** PC6: the player's full name; required when `numberImplied` is true (the title must show every name token). */
  player?: string | null;
  /**
   * PC6 (Karim, Dec 9 2026): true only when the set checklist shows the player has exactly one card in that insert or
   * set (the checker re-checks it). A kept title without the card number is then accepted (warning number_implied) only
   * if it shows every set word, the player's full name and the card's year / season, and no other insert or edition
   * word. Other numbers and all other checks still apply.
   */
  numberImplied?: boolean | null;
  /** PC6: other inserts / editions of the set from the checklist; with numberImplied a title naming one is refused. */
  otherSetWords?: string[] | null;
}

export interface GuardProposed {
  grade: string;
  price: number;
  low?: number | null;
  high?: number | null;
  sampleSize: number;
  source: string;
  method: string;
  confidence?: number | null;
  /** PC4 index_adjusted: player index now / index on the sale date. Must match `index` (CompGuardInput). */
  indexFactor?: number | null;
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
  /** PC4 grade_multiplier: the card's current raw comp (price, method, CardComp id) and the multiplier used. */
  rawPrice?: number | null;
  rawSource?: string | null;
  rawMethod?: string | null;
  rawCompId?: number | null;
  multiplier?: number | null;
}

/** PC4 index_adjusted evidence: the player's Card Ladder index now and at its last point on or before the sale date. */
export interface GuardIndex {
  now: number;
  nowDate: string;
  then: number;
  thenDate: string;
}

/** PC1b: the latest comp already stored for the same card and grade. */
export interface GuardPrevious {
  grade: string;
  price: number;
  date?: string | null;
  /** PC4: the previous comp's source and method, and the date of its newest kept sale (re-check 3). */
  source?: string | null;
  method?: string | null;
  newestSaleDate?: string | null;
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
  /** PC4 index_adjusted: index evidence; the guard recomputes indexFactor = now / then. */
  index?: GuardIndex | null;
  /**
   * PC4 grade_multiplier: true when the exact card has any PSA/BGS/SGC/CGC sale, any grade, in the last 24 months
   * (the job checks every source). Must be a boolean: missing = refused.
   */
  anyGradedSale?: boolean | null;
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
  | "index_adjusted"
  | "grade_multiplier"
  | "graded_sale_exists"
  | "reject_reason_wrong"
  | "previous_market";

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
export const NO_SALES_SOURCES = ["estimate", "owner_set", "ratio_to_base"];
export const FORBIDDEN_SOURCES = ["workbook_import"];
export const MARKET_DAYS = 90;
export const ESTIMATE_MAX_DAYS = 730; // 24 months
export const OWN_PRICE_TOL = 0.01; // ±1%
export const VALUE_JUMP = 0.5; // a value more than 50% away from the previous comp needs a reason
/** Market comps are a median (one sale = single). Averages are never a value (skill: value = median). */
export const MARKET_METHODS = ["median", "single"];
export const FORBIDDEN_METHODS = ["mean", "average", "avg"];
const DAY_MS = 86_400_000;

/**
 * Karim, Dec 9 2026 (PC4): the only estimate methods allowed. index_adjusted = newest exact sale of the grade older than
 * 90 days (max 730) x player index now / index then; grade_multiplier = raw comp x GRADE_MULTIPLIERS[grade], only while
 * the card has no graded sale (any grader, any grade) in 24 months.
 */
export const ALLOWED_ESTIMATE_METHODS = ["index_adjusted", "grade_multiplier"];
/**
 * Karim, Dec 9 2026: flat for every card. Grades not listed have no multiplier: their grade_multiplier comps are refused.
 * Change the numbers here only with Karim's yes.
 */
export const GRADE_MULTIPLIERS: Readonly<Record<string, number>> = Object.freeze({ "PSA 10": 5, "PSA 9": 2 });
export const PRICE_TOL = 0.01; // $0.01: estimate price vs its formula
export const INDEX_FACTOR_TOL = 0.0001; // relative: |indexFactor - now/then| <= 1e-4 x now/then
/** index_adjusted evidence windows (checker, PC4): index "now" at most 7 days old; "then" at most 31 days before the sale. */
export const INDEX_NOW_MAX_DAYS = 7;
export const INDEX_THEN_MAX_GAP_DAYS = 31;
/** An index factor outside [1/3, 3] needs a reason (checker, PC4). */
export const INDEX_FACTOR_MIN = 1 / 3;
export const INDEX_FACTOR_MAX = 3;
/** grade_multiplier raw input: a comp from real sales (these sources, method median/single) or an approved owner value. */
export const RAW_SALE_SOURCES = ["ebay", "ebay_sold", "cardladder", "cardladder_sales", "psa_apr"];
export const RAW_OWNER_SOURCES = ["owner_set", "ratio_to_base"];
/**
 * PC7 (Karim, Dec 9 2026): the raw input may also be an index-adjusted raw estimate (source estimate, method
 * index_adjusted). Every other estimate method (grade_multiplier, thin_blend ...) stays refused.
 */
export const RAW_ESTIMATE_METHODS = ["index_adjusted"];
/** Rejection reasons that say a sale is not this card at all: such a graded sale does not block the multiplier. */
export const NOT_THIS_CARD_REASONS = ["card", "parallel_word", "auto_mismatch", "lot", "own_sale"];
const GRADED_LABELS = ["PSA", "BGS", "SGC", "CGC"];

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
  // PC6: Donruss Optic Argyle
  "argyle",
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
/**
 * G1 (Dec 26 2026): an autograph word that the title directly negates is not an autograph claim. Anything ambiguous is
 * not a negation, so the word stays a claim and rejects (sale check 6). Matched on the raw title, lower-cased.
 * - no / non / without + auto | autograph | autographed | signed | signature, whitespace or one hyphen between. Not when
 *   "number" or "#" stands before it ("Number No Auto" is a card number), and a negated signed / signature followed by
 *   series / edition / set is a product name ("No Signature Series").
 * - "not auto" / "not signed" / "not autographed" only at the start of the title or directly after a separator
 *   (- | , / ( ); a hyphen glued to a word is not a separator), never after another word ("Believe it or not Auto",
 *   "Why not Auto") and never in a title with a "?".
 * - "unsigned".
 * - Auto / autograph words after a negated auto word with only whitespace between are the same phrase ("No Auto
 *   Autograph", keyword stuffing). A separator ends the phrase: "No Auto - Autograph" still rejects.
 * Everything else stays strict: "AU", "RPA", a second auto word elsewhere in the title.
 */
const NEG_TAIL = String.raw`(?:\s+(?:autographed|autographs|autograph|autos|auto))*`;
const NEG_END = "(?=[^a-z0-9]|$)";
const NEG_NO_RE = new RegExp(
  String.raw`(^|[^a-z0-9])(?<!(?:number|#)[\s.:-]*)(?:no|non|without)(?:\s+|-)(?:(?:autographed|autograph|auto)${NEG_TAIL}|(?:signed|signature)(?![\s-]+(?:series|editions?|sets?)(?:[^a-z0-9]|$)))${NEG_END}`,
  "g",
);
const NEG_NOT_RE = new RegExp(
  String.raw`(^\s*|[|,/()]\s*|(?<![a-z0-9])-\s*)(?<!why[\s-]*)not(?:\s+|-)(?:(?:autographed|auto)${NEG_TAIL}|signed)${NEG_END}`,
  "g",
);
const NEG_UN_RE = new RegExp(`(^|[^a-z0-9])unsigned${NEG_END}`, "g");
/** The raw title, lower-cased, with its negated autograph phrases blanked: what is left is what the title claims. */
export const stripNegatedAuto = (title: string): string => {
  const t = title.toLowerCase().replace(NEG_NO_RE, "$1 ").replace(NEG_UN_RE, "$1 ");
  return t.includes("?") ? t : t.replace(NEG_NOT_RE, "$1 ");
};
const GRADERS = ["PSA", "BGS", "SGC", "CGC", "BECKETT", "TAG", "HGA", "GMA", "ISA", "CSG", "VGC", "KSA", "AGS"];

const norm = (s: unknown): string =>
  (typeof s === "string" || typeof s === "number" ? String(s) : "")
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** PC6: accents folded ("Mbappé" = "mbappe", "Ødegaard" = "odegaard"); used for the surname and set-word checks. */
const fold = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/ß/g, "ss")
    .replace(/ł/g, "l")
    .replace(/đ/g, "d");
/** Name suffixes that are not part of the name a title must show. */
const NAME_SUFFIXES = ["jr", "sr", "ii", "iii", "iv", "junior"];
/** PC6: the folded tokens of a full name a title must show (suffixes dropped; a one-name player has one token). */
export function nameTokens(player: unknown): string[] {
  const words = fold(norm(player)).replace(/[.,']/g, "").split(" ").filter(Boolean);
  const kept = words.filter((w) => !NAME_SUFFIXES.includes(w));
  return kept.length ? kept : words;
}
/**
 * PC6: insert / edition words. With numberImplied, a title naming one that is not in the card's own set, item or
 * parallel is another card (checker finding, Dec 9 2026). `card.otherSetWords` adds the checklist's own.
 */
export const INSERT_WORDS = [
  "japan edition", "sapphire", "swerve", "future stars", "design variation", "variation", "kaboom", "manga", "downtown",
  "flashback", "prized footballers", "legends", "power players", "road to glory", "black lazer", "renaissance",
  "sorcerers", "footwork", "8 bit", "mini diamond", "hobby masters", "stadium club", "merlin", "finest", "chrome",
  "select", "prizm", "mosaic", "optic", "bundesliga", "euro", "world cup",
  // PC6 re-check (Dec 9 2026)
  "dual", "triple", "women's", "womens", "signature series", "update", "1st edition", "starball", "hidden gems",
  "kick off", "fortune 15", "superstar", "knockout", "gilded", "topps now", "deco",
  // PC6 re-check 2: sibling releases whose name contains the set's name
  "heritage", "mini", "overtime", "lunar", "midnight", "inception", "museum", "tier one", "pristine",
];
/** Grade labels that hold an insert word ("BGS Pristine 10" is a grade, not Topps Pristine); blanked before matching. */
const GRADE_WORD_RE = /(^|[^a-z0-9])(bgs|beckett)\s+pristine(?=[^a-z0-9]|$)/g;
/** PC6: plurals folded for insert matching ("flashbacks" = "flashback", "legend" = "legends"); apostrophes dropped. */
const singular = (text: string): string =>
  text
    .replace(/['\u2019]/g, "")
    .split(" ")
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && w !== "series" ? w.slice(0, -1) : w))
    .join(" ");
/** PC6 set-word synonyms, expanded in titles and set names before the set-word check. */
const SET_SYNONYMS: [RegExp, string][] = [
  [/\bucc\b/g, "uefa club competitions"],
  [/\bucl\b/g, "uefa champions league"],
  [/\b(epl|pl)\b/g, "premier league"],
];
const expandSet = (s: string) => SET_SYNONYMS.reduce((t, [re, to]) => t.replace(re, to), s);
/** Set words that need not be in a title (fillers and two-digit season numbers). */
const SET_FILLER = ["panini", "topps", "to", "the"];
/** Any of these in a title satisfies the set word "autographs" / "autograph" / "auto". */
const AUTO_SET_WORDS = ["auto", "autos", "autograph", "autographs", "signature", "signatures"];
/** PC6: words that name the Panini Optic / Prizm family, not a parallel ("Optic Argyle" -> "argyle"). */
const FAMILY_WORDS = ["optic", "prizm", "donruss", "panini"];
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
  const re = /#\s*([a-z]{0,4}[-\s]?\d{1,4}[a-z]?)(?![a-z0-9])(?!\s*\/)/gi;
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
  if (!isNum(proposed.price) || proposed.price <= 0) errors.push({ code: "input", message: "proposed.price must be a positive number" });

  const sales = input.sales;
  const ledger = Array.isArray(input.ledger) ? input.ledger : [];
  const ownIds = (Array.isArray(input.ownSellerIds) ? input.ownSellerIds : []).map((s) => norm(s)).filter(Boolean);
  const source = String(proposed.source ?? "");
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

  // I1 (PC4 check): a sale rejected as sale_age must really be older than the limit for this source.
  // index_adjusted (re-check 2): older sales than the kept one may be recorded as sale_age; a newer one may not (the
  // newest exact sale of the grade is the one used).
  const ageLimitFor = isEstimate ? ESTIMATE_MAX_DAYS : MARKET_DAYS;
  const keptTs = isEstimate && method === "index_adjusted" && kept.length === 1 ? toTime(kept[0].s.date) : NaN;
  sales.forEach((s, i) => {
    if (!s || typeof s !== "object" || s.kept === true || String(s.rejectReason ?? "").trim() !== "sale_age") return;
    const ts = toTime(s.date);
    if (!Number.isFinite(ts) || !Number.isFinite(now)) return;
    const age = (now - ts) / DAY_MS;
    if (isEstimate && method === "index_adjusted") {
      if (Number.isFinite(keptTs) && ts > keptTs) {
        errors.push({ code: "reject_reason_wrong", sale: i, message: "rejected as sale_age but newer than the kept sale: the newest exact sale is the one used" });
      }
      return;
    }
    if (age <= ageLimitFor) {
      errors.push({ code: "reject_reason_wrong", sale: i, message: `rejected as sale_age but ${Math.floor(age)} days old (limit ${ageLimitFor})` });
    }
  });

  // Re-check 3: an estimate is refused while the previous comp of the grade is a real-sale comp with a sale inside 90 days.
  if (isEstimate && ALLOWED_ESTIMATE_METHODS.includes(method) && prev && typeof prev === "object") {
    const pSource = String(prev.source ?? "").trim().toLowerCase();
    const pMethod = String(prev.method ?? "").trim().toLowerCase();
    // Fail closed: an estimate's previous comp must say what it was.
    if (!pSource || !pMethod) {
      errors.push({ code: "input", message: "previous.source and previous.method are required when an estimate supplies previous" });
    } else if (prev.grade === grade && RAW_SALE_SOURCES.includes(pSource) && MARKET_METHODS.includes(pMethod)) {
      // A comp's sales are never newer than the comp: without newestSaleDate, its own date (asOf) is the bound.
      const nsTs = toTime(prev.newestSaleDate);
      const usedDate = Number.isFinite(nsTs) ? prev.newestSaleDate : prev.date;
      const pTs = Number.isFinite(nsTs) ? nsTs : toTime(prev.date);
      if (!Number.isFinite(pTs)) {
        errors.push({ code: "input", message: `previous ${grade} comp is a sale ${pMethod}: previous.newestSaleDate or previous.date is required (a date)` });
      } else if (Number.isFinite(now) && Math.floor(now / DAY_MS) - Math.floor(pTs / DAY_MS) <= MARKET_DAYS) { // calendar days
        errors.push({
          code: "previous_market",
          message: `the previous ${grade} comp (${pSource} ${pMethod}) has ${usedDate === prev.newestSaleDate ? "a sale from" : "its date"} ${usedDate}, inside ${MARKET_DAYS} days: use the 90-day median`,
        });
      }
    }
  }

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
  const ageLimit = ageLimitFor;
  let newestKeptAge = Infinity;

  // PC1b card identity: number parts and the card's years / seasons.
  const numParts = numberParts(card.number);
  const numCore = numberCore(card.number);
  const numRe = numParts.length
    ? new RegExp(`(^|[^a-z0-9])#?\\s*${numParts.map((p) => (/^\d+$/.test(p) ? `0*${Number(p)}` : esc(p))).join("[-\\s.]?")}(?![a-z0-9])`)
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
  // PC6: number implied by the checklist (only === true); the number's digits for a prefixless "#7" on card FF-7.
  const implied = card.numberImplied === true;
  const numHasLetters = numParts.some((p) => /^[a-z]+$/.test(p));
  const numDigits = numParts.filter((p) => /^\d+$/.test(p)).map((p) => String(Number(p))).join("");
  const prefixless = (h: string) => implied && numHasLetters && !!numDigits && !/[a-z]/i.test(h) && numberCore(h) === numDigits;
  const playerTokens = card.player ? nameTokens(card.player) : [];
  const impliedSetWords = [...new Set(expandSet(fold(canon(norm(card.set)))).split(" "))].filter(
    (w) => w && !SET_FILLER.includes(w) && !/^(19|20)\d{2}$/.test(w) && !/^\d{2}$/.test(w),
  );
  const ownText = expandSet(fold(canon(norm([card.set, card.item, card.parallel].filter(Boolean).join(" ")))));
  let extraInserts: string[] = [];
  if (card.otherSetWords !== undefined && card.otherSetWords !== null) {
    if (!Array.isArray(card.otherSetWords) || card.otherSetWords.some((w) => typeof w !== "string")) {
      errors.push({ code: "input", message: "card.otherSetWords must be an array of strings" });
    } else extraInserts = card.otherSetWords.map((w) => fold(canon(norm(w)))).filter(Boolean);
  }
  // PC6 re-check: an implied number needs the checklist's other insert / edition names for the release.
  if (implied && Array.isArray(card.otherSetWords) && !extraInserts.length) {
    errors.push({ code: "input", message: "card.otherSetWords is empty: numberImplied needs the checklist's other inserts / editions" });
  } else if (implied && (card.otherSetWords === undefined || card.otherSetWords === null)) {
    errors.push({ code: "input", message: "card.otherSetWords is missing: numberImplied needs the checklist's other inserts / editions" });
  }
  const ownInsertText = singular(ownText);
  const insertWords = [...new Set([...INSERT_WORDS.map((w) => fold(norm(w))), ...extraInserts].map(singular))].filter(
    (w) => w && !hasWord(ownInsertText, w),
  );
  const setNameYears = new Set((norm(card.set).match(/(19|20)\d{2}/g) ?? []).map(Number));
  /** PC6 year check for an implied number: the title must show the card's year or season. "" = ok. */
  const impliedYearProblem = (title: string): string => {
    const ty = titleYears(title);
    if (seasonM) {
      const first = Number(seasonM[1]);
      const second = first + 1;
      const two = (n: number) => String(n % 100).padStart(2, "0");
      const slashPair = new RegExp(`(^|[^\\d#/])${two(first)}\\s*/\\s*${two(second)}(?![\\d/])`).test(title);
      if (ty.singles.some((y) => y === first && !setNameYears.has(y))) return `shows ${first} alone (card season ${yearStr})`;
      if (ty.pairs.some(([a]) => a === first) || slashPair || ty.singles.includes(second)) return "";
      return `shows no year of season ${yearStr}`;
    }
    if (cardYears.length === 1) {
      if (ty.pairs.length) return `shows a season pair (card year ${yearStr})`;
      return ty.singles.includes(cardYears[0]) ? "" : `does not show year ${yearStr}`;
    }
    return "card has no year to match";
  };
  /** PC6: every reason a title without the card number is not this card ([] = same card and set). */
  const impliedProblems = (title: string, prizmAlias: boolean): string[] => {
    const folded = expandSet(fold(canon(norm(title))));
    const out: string[] = [];
    const missingSet = impliedSetWords.filter(
      (w) => !hasWord(folded, w) && !(AUTO_SET_WORDS.includes(w) && AUTO_SET_WORDS.some((a) => hasWord(folded, a))),
    );
    if (!impliedSetWords.length) out.push("the card has no set to match");
    else if (missingSet.length) out.push(`misses set word(s) ${missingSet.join(", ")}`);
    if (!playerTokens.length) out.push("card.player is missing (required with numberImplied)");
    else {
      const missingName = playerTokens.filter((w) => !hasWord(folded, w));
      if (missingName.length) out.push(`misses the player's name ${missingName.join(", ")}`);
    }
    const insertTitle = singular(folded.replace(GRADE_WORD_RE, "$1 $2 "));
    const inserts = insertWords.filter((w) => hasWord(insertTitle, w) && !(w === "prizm" && prizmAlias));
    if (inserts.length) out.push(`names another insert / edition: ${inserts.join(", ")}`);
    const y = impliedYearProblem(title);
    if (y) out.push(y);
    return out;
  };
  // PC6 parallel alias: an Optic / Prizm-family card whose parallel name is in the title: "prizm" there is part of it.
  const familyText = canon(norm([card.parallel, card.set].filter(Boolean).join(" ")));
  const isFamily = hasWord(familyText, "optic") || hasWord(familyText, "prizm");
  const parallelName = canon(norm(card.parallel))
    .split(" ")
    .filter((w) => w && !FAMILY_WORDS.includes(w))
    .join(" ");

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
  const autoCheck = (t: string, at: Partial<GuardIssue>, rawTitle: string) => {
    // G1: a directly negated auto word ("No Auto") is not a claim: it neither rejects a non-auto card nor satisfies an auto card.
    const claimed = cleanTitle(stripNegatedAuto(rawTitle));
    const autoInTitle = AUTO_WORDS.filter((w) => hasWord(claimed, w) && !hasWord(cardText, w));
    const memInTitle = MEM_WORDS.filter((w) => hasWord(t, w) && !hasWord(cardText, w));
    if (card.isAuto) {
      if (!AUTO_WORDS.some((w) => hasWord(claimed, w))) {
        errors.push({ code: "auto_mismatch", ...at, message: claimed === t ? "card is an auto; title has no auto word" : "card is an auto; title says it is not an auto" });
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
  for (const { i, s } of kept) {
    const errorsBefore = errors.length;
    let impliedOk = false;
    const title = typeof s.title === "string" ? s.title : "";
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
      const titleNums = numCore ? hashNumbers(title).filter((h) => numberCore(h) !== numCore) : [];
      // PC6: with numberImplied, "#7" on card FF-7 is the number without its prefix, not another card.
      const otherNums = titleNums.filter((h) => !prefixless(h));
      if (numRe && !numShown) {
        if (!implied) {
          errors.push({ code: "card", sale: i, message: `title does not show card number ${card.number}` });
        } else {
          const alias = isFamily && !!parallelName && hasWord(t, parallelName);
          const problems = impliedProblems(title, alias);
          if (problems.length) {
            errors.push({ code: "card", sale: i, message: `title does not show card number ${card.number} and ${problems.join("; ")}` });
          } else impliedOk = true;
        }
      }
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
    const words = [...titlePhrases].filter(
      (p) => !cardPhrases.has(p) && !(p === "prizm" && isFamily && parallelName && hasWord(t, parallelName)),
    );
    if (words.length) {
      errors.push({
        code: "parallel_word",
        sale: i,
        message: `title has ${words.join(", ")} (card parallel: ${isBase ? "base" : card.parallel})`,
      });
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

    autoCheck(t, { sale: i }, title);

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
        errors.push({ code: "grade_mismatch", sale: i, message: `proposed ${grade}; title shows ${what.join(", ")}` });
      } else if (!exact) {
        errors.push({ code: "grade_mismatch", sale: i, message: `proposed ${grade}; title shows no grade` });
      }
    }

    lotCheck(t, { sale: i });
    ownSaleCheck(s, ts, { sale: i });
    // PC6: the warning only for a sale that passed every check.
    if (impliedOk && errors.length === errorsBefore) {
      warnings.push({ code: "number_implied", sale: i, message: `title does not show card number ${card.number}: accepted as the player's only card in ${card.set} (checklist)` });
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
          autoCheck(cleanTitle(title), at, title);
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

  if (isEstimate && method !== "index_adjusted" && kept.length && newestKeptAge > 365) {
    warnings.push({ code: "no_market_12m", message: "newest kept sale is older than 12 months: confidence 1, report 'no market in 12 months'" });
  }
  // PC4: the two allowed estimate methods (Karim, Dec 9 2026).
  if (isEstimate && method === "index_adjusted") {
    const issue = (message: string, extra: Partial<GuardIssue> = {}) => errors.push({ code: "index_adjusted", ...extra, message });
    if (kept.length !== 1) issue(`needs exactly one kept sale (the newest exact sale of the grade); ${kept.length} given`);
    if (proposed.sampleSize !== 1) issue(`sampleSize must be 1, not ${proposed.sampleSize}`);
    if (proposed.confidence !== 1) issue(`confidence must be 1, not ${proposed.confidence ?? "(none)"}`);
    // M2: one sale has no range: none, or low = high = price.
    const noLow = proposed.low === null || proposed.low === undefined;
    const noHigh = proposed.high === null || proposed.high === undefined;
    if (!(noLow && noHigh) && !(proposed.low === proposed.price && proposed.high === proposed.price)) {
      issue("one sale has no range: leave low/high empty or set both to the price");
    }
    if (Array.isArray(input.signals) && input.signals.length) issue("takes no signals: the exact card's own sale only");
    const factor = proposed.indexFactor;
    const factorOk = isNum(factor) && factor > 0;
    if (!factorOk) issue("indexFactor missing or not a positive number");
    const ix = input.index;
    let ixOk = false;
    if (!ix || typeof ix !== "object") {
      issue("index evidence missing: index { now, nowDate, then, thenDate }");
    } else {
      const nowT = toTime(ix.nowDate);
      const thenT = toTime(ix.thenDate);
      if (!isNum(ix.now) || ix.now <= 0 || !isNum(ix.then) || ix.then <= 0) issue("index now / then must be positive numbers");
      else if (!Number.isFinite(nowT) || !Number.isFinite(thenT)) issue("index nowDate / thenDate must be dates");
      else ixOk = true;
      if (ixOk && Number.isFinite(now)) {
        const lag = Math.floor(now / DAY_MS) - Math.floor(nowT / DAY_MS);
        if (lag < -1) issue("index nowDate is in the future");
        else if (lag > INDEX_NOW_MAX_DAYS) issue(`index nowDate is ${lag} days old (max ${INDEX_NOW_MAX_DAYS})`);
      }
      const ratio = ixOk ? ix.now / ix.then : NaN;
      if (ixOk && factorOk && Math.abs((factor as number) - ratio) > INDEX_FACTOR_TOL * ratio + 1e-12) {
        issue(`indexFactor ${factor} is not index now / then (${ix.now} / ${ix.then} = ${ratio.toFixed(6)})`);
      }
      // I3: a factor outside [1/3, 3] needs a reason.
      const reason = typeof input.reason === "string" ? input.reason.trim() : "";
      // Same relative tolerance as the factor check.
      const outside = (factor as number) < INDEX_FACTOR_MIN * (1 - INDEX_FACTOR_TOL) || (factor as number) > INDEX_FACTOR_MAX * (1 + INDEX_FACTOR_TOL);
      if (factorOk && outside && !reason) {
        issue(`indexFactor ${factor} is outside 1/3 to 3: give a reason`);
      }
    }
    if (kept.length === 1) {
      const s = kept[0].s;
      const ts = toTime(s.date);
      if (Number.isFinite(ts) && Number.isFinite(now) && (now - ts) / DAY_MS <= MARKET_DAYS) {
        errors.push({ code: "sale_age", sale: kept[0].i, message: `sale is within ${MARKET_DAYS} days: use the 90-day median, not index_adjusted` });
      }
      if (ixOk && ix && Number.isFinite(ts)) {
        // "The last index point on or before the sale date" (date-only: compare UTC days).
        const saleDay = Math.floor(ts / DAY_MS);
        const thenDay = Math.floor(toTime(ix.thenDate) / DAY_MS);
        if (thenDay > saleDay) issue(`index thenDate ${ix.thenDate} is after the sale date`, { sale: kept[0].i });
        else if (saleDay - thenDay > INDEX_THEN_MAX_GAP_DAYS) {
          issue(`index thenDate ${ix.thenDate} is ${saleDay - thenDay} days before the sale (max ${INDEX_THEN_MAX_GAP_DAYS})`, { sale: kept[0].i });
        }
        if (Math.floor(toTime(ix.nowDate) / DAY_MS) < saleDay) issue(`index nowDate ${ix.nowDate} is before the sale date`, { sale: kept[0].i });
      }
      if (factorOk && isNum(s.price) && isNum(proposed.price) && Math.abs(proposed.price - s.price * (factor as number)) > PRICE_TOL + 1e-9) {
        issue(`price ${proposed.price} is not sale ${s.price} x indexFactor ${factor} (${(s.price * (factor as number)).toFixed(2)})`, { sale: kept[0].i });
      }
    }
  }
  if (isEstimate && method === "grade_multiplier") {
    const issue = (message: string, extra: Partial<GuardIssue> = {}) => errors.push({ code: "grade_multiplier", ...extra, message });
    if (!gradeMatch) issue(`grade ${grade || "(none)"} is not a graded label: never a raw value from graded`);
    const configured = Object.prototype.hasOwnProperty.call(GRADE_MULTIPLIERS, grade) ? GRADE_MULTIPLIERS[grade] : undefined;
    if (gradeMatch && configured === undefined) issue(`no approved multiplier for ${grade}`);
    if (typeof input.anyGradedSale !== "boolean") {
      issue("anyGradedSale must be true or false (the job checks every source for a graded sale in 24 months)");
    } else if (input.anyGradedSale) {
      errors.push({ code: "graded_sale_exists", message: "the card has a graded sale in 24 months: value it from sales (90-day median or index_adjusted)" });
    }
    if (kept.length) issue(`takes no exact-card sales of ${grade}; ${kept.length} kept given (a graded sale blocks the multiplier)`);
    // M1: no sales, no range, confidence 1.
    if (proposed.sampleSize !== 0) issue(`sampleSize must be 0, not ${proposed.sampleSize}`);
    if (proposed.confidence !== 1) issue(`confidence must be 1, not ${proposed.confidence ?? "(none)"}`);
    if ((proposed.low !== null && proposed.low !== undefined) || (proposed.high !== null && proposed.high !== undefined)) {
      issue("takes no low/high range");
    }
    // I1: any graded sale (PSA/BGS/SGC/CGC) of the card in 24 months in the input blocks the multiplier, unless it was
    // rejected as not this card.
    const gradedSale = (list: unknown, at: (i: number) => Partial<GuardIssue>) => {
      if (!Array.isArray(list)) return;
      list.forEach((s: GuardSale, i: number) => {
        if (!s || typeof s !== "object" || typeof s.title !== "string") return;
        if (s.kept !== true && NOT_THIS_CARD_REASONS.includes(String(s.rejectReason ?? "").trim())) return;
        if (!gradesIn(s.title).some((g) => GRADED_LABELS.includes(g.grader))) return;
        const ts = toTime(s.date);
        if (Number.isFinite(ts) && Number.isFinite(now) && (now - ts) / DAY_MS > ESTIMATE_MAX_DAYS) return;
        errors.push({ code: "graded_sale_exists", ...at(i), message: "a graded sale of the card in 24 months is in the input: the multiplier is not allowed" });
      });
    };
    gradedSale(sales, (i) => ({ sale: i }));
    if (Array.isArray(input.signals)) input.signals.forEach((g, j) => g && typeof g === "object" && gradedSale(g.sales, (i) => ({ signal: j, sale: i })));
    const sigs = Array.isArray(input.signals) ? input.signals.filter((g) => g && typeof g === "object" && g.kind === "grade_multiplier") : [];
    if (!Array.isArray(input.signals) || input.signals.length !== 1 || sigs.length !== 1) {
      issue('needs exactly one signal { kind: "grade_multiplier", rawPrice, rawMethod, multiplier }');
    } else {
      const g = sigs[0];
      const at = { signal: 0 };
      const rawOk = isNum(g.rawPrice) && g.rawPrice > 0;
      const multOk = isNum(g.multiplier) && g.multiplier > 0;
      if (!rawOk) issue("rawPrice missing or not a positive number", at);
      if (!multOk) issue("multiplier missing or not a positive number", at);
      if (g.grade !== undefined && g.grade !== null && g.grade !== "raw") issue(`signal grade must be raw, not ${g.grade}`, at);
      // I4: the raw comp is from real sales (median / single), an approved owner value or (PC7) an index_adjusted raw
      // estimate; case-insensitive.
      const rawMethod = typeof g.rawMethod === "string" ? g.rawMethod.trim().toLowerCase() : "";
      const rawSource = typeof g.rawSource === "string" ? g.rawSource.trim().toLowerCase() : "";
      if (!rawMethod) issue("rawMethod missing (the raw comp's method)", at);
      if (!rawSource) issue("rawSource missing (the raw comp's source)", at);
      if (rawMethod && rawSource) {
        const fromSales = RAW_SALE_SOURCES.includes(rawSource) && MARKET_METHODS.includes(rawMethod);
        const owner = RAW_OWNER_SOURCES.includes(rawSource);
        const indexed = rawSource === "estimate" && RAW_ESTIMATE_METHODS.includes(rawMethod);
        if (!fromSales && !owner && !indexed) {
          issue(`raw comp ${rawSource} / ${rawMethod} is not a sale median, an owner value or an index_adjusted estimate (other estimates, workbook and CL values are not raw inputs)`, at);
        }
      }
      // M6: the raw CardComp used must be named.
      if (!Number.isInteger(g.rawCompId) || (g.rawCompId as number) <= 0) issue("rawCompId (the raw CardComp id) must be a positive integer", at);
      if (multOk && configured !== undefined && Math.abs((g.multiplier as number) - configured) > 1e-9) {
        issue(`multiplier ${g.multiplier} is not the approved ${grade} multiplier ${configured}`, at);
      }
      if (rawOk && multOk && isNum(proposed.price) && Math.abs(proposed.price - (g.rawPrice as number) * (g.multiplier as number)) > PRICE_TOL + 1e-9) {
        issue(`price ${proposed.price} is not rawPrice ${g.rawPrice} x ${g.multiplier} (${((g.rawPrice as number) * (g.multiplier as number)).toFixed(2)})`, at);
      }
    }
  }

  if (!ownIds.length && !ledger.length && (kept.length || signalKept)) {
    warnings.push({ code: "own_check_empty", message: "no ownSellerIds and no ledger: own-sale check had nothing to compare" });
  }
  // PC6 re-check: no number_implied warning when the comp itself has an error (one with no sale index).
  if (errors.some((e) => e.sale === undefined)) {
    for (let k = warnings.length - 1; k >= 0; k--) if (warnings[k].code === "number_implied") warnings.splice(k, 1);
  }
  return done();
}

/** For the CLI: JSON with ISO dates. `now` is required (no clock default: the rules depend on it). */
export function compGuardFromJson(json: unknown): CompGuardResult {
  return compGuard(json as CompGuardInput);
}

/**
 * Karim, Nov 19 2026: estimate comps withdrawn. Dec 9 2026 (PC4): except the methods in ALLOWED_ESTIMATE_METHODS,
 * which compGuard checks itself.
 */
export const WITHDRAWN_SOURCES = ["estimate"];

/** What the CLI (and every job) runs: compGuard plus the rule that refuses estimate comps other than the allowed methods. */
export function compGuardPolicy(json: unknown): CompGuardResult {
  const r = compGuardFromJson(json);
  const source = String((json as CompGuardInput | null)?.proposed?.source ?? "");
  const method = String((json as CompGuardInput | null)?.proposed?.method ?? "");
  if (!WITHDRAWN_SOURCES.includes(source) || ALLOWED_ESTIMATE_METHODS.includes(method)) return r;
  const issue: GuardIssue = {
    code: "estimate_withdrawn",
    message: `estimate method ${method || "(none)"} is withdrawn: only ${ALLOWED_ESTIMATE_METHODS.join(" and ")} (Dec 9 2026); else the 90-day median, else no value`,
  };
  return { ...r, ok: false, errors: [...r.errors, issue] };
}

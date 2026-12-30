import { numberOrNull } from "./number.ts";

/** The Vault's max bid for another raw copy of a card (C5): what to pay so grading it still makes money. */

export type MaxBidCard = {
  raw: number | null;
  psa9: number | null;
  psa10: number | null;
  popTotal: number | null;
  pop9: number | null;
  pop10: number | null;
};

/**
 * PSA pop counts cards people chose to submit, so a random raw buy grades lower than pop suggests: gemHaircut and
 * psa9Haircut scale the pop PSA 10 and PSA 9 rates (Karim's own submitted results were 3 PSA 10, 1 PSA 9, 6 PSA 8 of 10).
 * The removed share is valued at raw. sellFee = eBay selling fees on the graded sale, targetMultiple = (EV after fees -
 * gradingFee) / bid, rawCap = the most of the raw price to pay. Editable in Assumptions.
 */
export type MaxBidConfig = {
  gradingFee: number | null; assumedGem: number; assumed9: number; gemHaircut: number; psa9Haircut: number;
  sellFee: number; targetMultiple: number; rawCap: number;
};
export const DEFAULT_CONFIG: MaxBidConfig = {
  gradingFee: 32.99, assumedGem: 0.2, assumed9: 0.5, gemHaircut: 0.6, psa9Haircut: 0.5, sellFee: 0.13, targetMultiple: 2, rawCap: 0.8,
};

/**
 * Config from Assumption rows (key -> value). The fee must be there. A row that is not there keeps its default; a row
 * that is there but unreadable is NaN, which gives no max bid.
 */
export function maxBidConfigFromAssumptions(a: Record<string, unknown>): MaxBidConfig {
  const setting = (key: string, byDefault: number) => (a[key] === undefined ? byDefault : numberOrNull(a[key]) ?? NaN);
  return {
    ...DEFAULT_CONFIG,
    gradingFee: numberOrNull(a.fee_to_grade_a_raw_in_hand_card),
    gemHaircut: setting("snipe_gem_haircut", DEFAULT_CONFIG.gemHaircut),
    psa9Haircut: setting("snipe_psa9_haircut", DEFAULT_CONFIG.psa9Haircut),
    sellFee: setting("snipe_sell_fee", DEFAULT_CONFIG.sellFee),
    targetMultiple: setting("snipe_target_multiple", DEFAULT_CONFIG.targetMultiple),
    rawCap: setting("snipe_raw_cap", DEFAULT_CONFIG.rawCap),
  };
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Grade Screen formula: gem x PSA 10 + PSA 9 rate x PSA 9 + rest x raw. Rates come from PSA pop (pre-screened submissions). */
export function expectedGraded(c: MaxBidCard, cfg: MaxBidConfig = DEFAULT_CONFIG): { ev: number; gem: number; r9: number; assumed: boolean } | null {
  if (c.psa10 === null || c.psa9 === null || c.raw === null) return null;
  if (c.popTotal && (c.pop9 ?? NaN) + (c.pop10 ?? NaN) > c.popTotal) return null; // counts that cannot be right
  const havePop = !!c.popTotal && c.pop10 !== null && c.pop9 !== null;
  // Assumed rates are already conservative, so the haircuts only apply to real pop data.
  const gem = havePop ? (c.pop10! / c.popTotal!) * cfg.gemHaircut : cfg.assumedGem;
  const r9 = havePop ? (c.pop9! / c.popTotal!) * cfg.psa9Haircut : cfg.assumed9;
  const ev = gem * c.psa10 + r9 * c.psa9 + Math.max(0, 1 - gem - r9) * c.raw;
  return { ev: round2(ev), gem, r9, assumed: !havePop };
}

/**
 * min((EV x (1 - sellFee) - gradingFee) / targetMultiple, rawCap x raw), rounded to cents. No EV (raw, PSA 9 or PSA 10
 * missing), no fee or a result <= 0 -> null: never a guess.
 */
export function maxBid(c: MaxBidCard, cfg: MaxBidConfig = DEFAULT_CONFIG): number | null {
  const g = expectedGraded(c, cfg);
  if (!g || c.raw === null || cfg.gradingFee === null || !(cfg.targetMultiple > 0)) return null;
  const bid = round2(Math.min((g.ev * (1 - cfg.sellFee) - cfg.gradingFee) / cfg.targetMultiple, cfg.rawCap * c.raw));
  return bid > 0 ? bid : null;
}

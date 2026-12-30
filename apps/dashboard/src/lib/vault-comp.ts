export type VaultComp = {
  id?: number | null; // V3a: CardComp.id, links the comp to its CompSale rows (absent in older fixtures)
  grade: string; price: number | null; method: string; source: string; asOf: string;
  // TB2: estimate range + confidence (null/absent on sale comps, hand-applied estimates and before the migration).
  low?: number | null; high?: number | null; confidence?: number | null;
};

/** Approved owner values (Karim's yes). Workbook "Value used" rows (source workbook_import) are old prices, not overrides. */
const OWNER_SOURCES = new Set(["owner_set", "ratio_to_base"]);
export const isOwnerValue = (c: Pick<VaultComp, "source">) => OWNER_SOURCES.has(c.source);

/**
 * Same-date rank: owner values first; then sale comps and other sources; then estimates (PC4, Dec 9 2026: a real sale
 * beats an estimate, and index_adjusted beats grade_multiplier); then Card Ladder values; workbook imports; no market.
 */
const tieRank = (c: VaultComp) => {
  if (isOwnerValue(c)) return 0;
  if (c.source === "no_market") return 6;
  if (c.source === "workbook_import") return 5;
  if (c.source === "cardladder_value") return 4;
  if (c.source !== "estimate") return 1;
  return c.method === "index_adjusted" ? 2 : 3;
};

/**
 * Newest comp wins; same date: tieRank (owner values, sale comps, index_adjusted, other estimates, Card Ladder values, workbook
 * imports, no market). Within one rank: value_used before sale comps, then the row written last.
 */
export const byRecency = (a: VaultComp, b: VaultComp) =>
  b.asOf.localeCompare(a.asOf) || tieRank(a) - tieRank(b) || Number(b.method === "value_used") - Number(a.method === "value_used") || (a.id && b.id ? b.id - a.id : 0);

/** A sale comp (median of sales), not a chosen value: excludes value_used rows, workbook or owner. */
export const isSaleComp = (c: Pick<VaultComp, "method">) => c.method !== "value_used";

/** Price-record label: where a chosen value came from; sale comps show their method. */
export const compLabel = (c: Pick<VaultComp, "method" | "source">) =>
  isOwnerValue(c) ? "owner value" : c.source === "cardladder_value" ? "Card Ladder value" : c.method === "value_used" ? "workbook value" : c.method;

/** Sources that are not built from real sales of the card. */
const NOT_SALE_SOURCES = new Set(["estimate", "owner_set", "ratio_to_base", "workbook_import", "cardladder_value", "cardladder_manual"]);

/** A comp built from real sales of the card: a sale median/single, or an index_adjusted estimate (one real sale). */
export const isRealSaleComp = (c: Pick<VaultComp, "method" | "source">) =>
  (c.source === "estimate" && c.method === "index_adjusted") ||
  (!NOT_SALE_SOURCES.has(c.source) && (c.method === "median" || c.method === "single"));

/**
 * PC4 (Karim, Dec 9 2026: "as soon as there is, we remove that equation"): a grade_multiplier comp is ignored once the
 * card has a comp built from real sales in any graded grade (any grader) dated on or after it.
 */
export const isSupersededMultiplier = (c: VaultComp, comps: VaultComp[]) =>
  c.source === "estimate" &&
  c.method === "grade_multiplier" &&
  comps.some((o) => o !== c && o.grade !== "raw" && isRealSaleComp(o) && o.asOf >= c.asOf);

/**
 * Card-comps Vault rule: a card's value at a grade = newest CardComp for that grade (tie-break: byRecency). When that
 * comp is a superseded grade_multiplier, the grade has no value until rule 1 or 2 gives one: no fallback to an older
 * comp, except an approved owner value (owner_set / ratio_to_base), which stands. `comps` must be all of the card's
 * comps (every grade). Used for the Vault "Value now", the max-bid inputs, the grading-table sale comps and the Snipe
 * prefill.
 */
export const vaultComp = <T extends VaultComp>(comps: T[], grade: string): T | undefined => {
  const ranked = comps.filter((c) => c.grade === grade).sort(byRecency);
  const top = ranked[0];
  if (!top || !isSupersededMultiplier(top, comps)) return top;
  return ranked.find(isOwnerValue);
};

/** C5: Vault max-bid inputs follow the Vault value at each grade, except a Card Ladder value (Karim, Dec 28 2026: never for a bid). */
export const maxBidInputs = (comps: VaultComp[]) => {
  const at = (grade: string) => { const c = vaultComp(comps, grade); return c && c.source !== "cardladder_value" ? c.price : null; };
  return { raw: at("raw"), psa9: at("PSA 9"), psa10: at("PSA 10") };
};

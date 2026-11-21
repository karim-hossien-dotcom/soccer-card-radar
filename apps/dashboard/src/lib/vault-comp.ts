export type VaultComp = {
  id?: number | null; // V3a: CardComp.id, links the comp to its CompSale rows (absent in older fixtures)
  grade: string; price: number | null; method: string; source: string; asOf: string; // price null only for no_market (R3)
  // TB2: estimate range + confidence (null/absent on sale comps, hand-applied estimates and before the migration).
  low?: number | null; high?: number | null; confidence?: number | null;
};

/** Approved owner values (Karim's yes). Workbook "Value used" rows (source workbook_import) are old prices, not overrides. */
const OWNER_SOURCES = new Set(["owner_set", "ratio_to_base"]);
export const isOwnerValue = (c: Pick<VaultComp, "source">) => OWNER_SOURCES.has(c.source);

/** Same-date rank: owner values first, workbook imports last, every other source in between. */
const tieRank = (c: VaultComp) => (isOwnerValue(c) ? 0 : c.source === "workbook_import" ? 2 : 1);

/**
 * Newest comp wins; same date: owner values win, workbook imports lose to any other source. Within one rank the
 * earlier rule stays (value_used before sale comps, then input order).
 */
export const byRecency = (a: VaultComp, b: VaultComp) =>
  b.asOf.localeCompare(a.asOf) || tieRank(a) - tieRank(b) || Number(b.method === "value_used") - Number(a.method === "value_used");

/** R3: "no market" marker: no 90-day sale and no CL value. Newest -> no value (older comps stay as history). */
export const NO_MARKET = "no_market";
/** R3: Karim's own value for a card-grade (written by the Vault "Set value" form). */
export const OWNER_SET = "owner_set";
/**
 * R3 (Karim, Nov 20 2026): a newer comp from these sources never replaces Karim's owner_set value (estimates, no_market
 * markers, old workbook rows). A newer sale median or Card Ladder value (cardladder_value, cardladder_manual) does.
 */
const NOT_OVER_OWNER = new Set(["estimate", NO_MARKET, "workbook_import"]);

/** A sale comp (median of sales), not a chosen value: excludes value_used rows, workbook or owner. */
export const isSaleComp = (c: Pick<VaultComp, "method">) => c.method !== "value_used";

/** Price-record label: where a chosen value came from; sale comps show their method. */
export const compLabel = (c: Pick<VaultComp, "method" | "source">) =>
  isOwnerValue(c) ? "owner value" : c.source === NO_MARKET ? "no market" : c.source === "cardladder_value" ? "CL value"
    : c.method === "value_used" ? "workbook value" : c.method;

/**
 * Card-comps Vault rule: a card's value at a grade = newest CardComp for that grade (tie-break: byRecency).
 * Comps only: never band/multiple estimates. Used for the Vault "Value now", the max-bid inputs, the grading-table
 * sale comps and the Snipe prefill.
 */
export const vaultComp = <T extends VaultComp>(comps: T[], grade: string): T | undefined => {
  const sorted = comps.filter((c) => c.grade === grade).sort(byRecency);
  const owner = sorted.find((c) => c.source === OWNER_SET);
  if (!owner) return sorted[0];
  // R3: owner_set stands until a newer sale median or Card Ladder value replaces it; estimates and no_market
  // markers never do.
  return sorted.find((c) => c === owner || !NOT_OVER_OWNER.has(c.source));
};

/** R3: the newest sale median of a grade, shown beside Karim's value as "market" (null when none). */
export const marketComp = <T extends VaultComp>(comps: T[], grade: string): T | undefined =>
  comps.filter((c) => c.grade === grade && c.price !== null && !isOwnerValue(c) && (c.method === "median" || c.method === "single")
    && c.source !== "workbook_import" && c.source !== "estimate").sort(byRecency)[0];

/** R3 Vault label for the comp behind a value: "Your value" (owner_set), "No market" (no_market), else none. */
export const valueTag = (c: Pick<VaultComp, "source"> | undefined): "Your value" | "No market" | null =>
  c?.source === OWNER_SET ? "Your value" : c?.source === NO_MARKET ? "No market" : null;

/** C5: Vault max-bid inputs follow the Vault value at each grade. */
export const maxBidInputs = (comps: VaultComp[]) => ({
  raw: vaultComp(comps, "raw")?.price ?? null,
  psa9: vaultComp(comps, "PSA 9")?.price ?? null,
  psa10: vaultComp(comps, "PSA 10")?.price ?? null,
});

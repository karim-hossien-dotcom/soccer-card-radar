/** Vault "Price as" scenario and the V1 card selection totals. Pure: no React, no I/O (storage is passed in). */

export type Scenario = "now" | "10" | "9" | "8";
export const SCENARIOS: readonly Scenario[] = ["now", "10", "9", "8"];
export const SELECTION_KEY = "vault.selection.v1";

export type ScenarioCard = {
  id: string;
  status: string;
  valueNow: number | null;
  psa10: number | null;
  psa9: number | null;
  psa8: number | null;
  cost: number | null;
};

/** Statuses priced at the Price as grade: raw cards and cards at PSA. Every other status (graded, sold, ...) keeps value now. */
const GRADEABLE = new Set(["raw", "at_grader"]);
const gradeable = (c: ScenarioCard) => GRADEABLE.has(c.status);

/**
 * "Price as" value: raw and at-PSA cards take the grade's comp; with no comp they have no value (null), not value now
 * (V4, Karim 2026-12-09): the totals count them as missing instead. Every other status keeps value now.
 */
export function scenarioValue(c: ScenarioCard, sc: Scenario): number | null {
  if (sc === "now" || !gradeable(c)) return c.valueNow;
  return sc === "10" ? c.psa10 : sc === "9" ? c.psa9 : c.psa8;
}

/** True when a raw or at-PSA card has no value for the Price as grade (tile text, counted as missing). */
export const missingGradeValue = (c: ScenarioCard, sc: Scenario) =>
  sc !== "now" && gradeable(c) && scenarioValue(c, sc) === null;

/** Tile text for a card with no value for the grade; also the end of the hero note. */
export const noGradeValueText = (sc: Exclude<Scenario, "now">) => `no PSA ${sc} value`;

/**
 * Sort keys (descending) for Value, Gain or loss and Upside vs now. Cards with no value for the grade sort last;
 * every other card without a value keeps main's key (value -1, gain -1e9, upside 0).
 */
export const SORT_MISSING = -2e9; // below main's -1e9 (gain with no value), so missing cards are always last
export const sortKeys = {
  value: (c: ScenarioCard, sc: Scenario) => scenarioValue(c, sc) ?? (missingGradeValue(c, sc) ? SORT_MISSING : -1),
  gain: (c: ScenarioCard, sc: Scenario) => cardGain(c, sc) ?? (missingGradeValue(c, sc) ? SORT_MISSING : -1e9),
  upside: (c: ScenarioCard, sc: Scenario) => {
    const v = scenarioValue(c, sc);
    return missingGradeValue(c, sc) ? SORT_MISSING : v === null || c.valueNow === null ? 0 : v - c.valueNow; // no value now: no upside to claim
  },
};

export const cardGain = (c: ScenarioCard, sc: Scenario) => {
  const v = scenarioValue(c, sc);
  return v === null || c.cost === null ? null : v - c.cost;
};

/**
 * Value sums every card with a value; cost every card with a cost; gain only cards with both.
 * `missing`: cards the total leaves out: no value at "now", or ungraded with no value for the Price as grade.
 */
export function vaultTotals(cards: ScenarioCard[], sc: Scenario) {
  let cost = 0, value = 0, gain = 0, missing = 0;
  for (const c of cards) {
    const v = scenarioValue(c, sc);
    if (v !== null) value += v;
    else if (sc === "now" || missingGradeValue(c, sc)) missing++;
    if (c.cost !== null) { cost += c.cost; if (v !== null) gain += v - c.cost; }
  }
  return { cost, value, gain, missing };
}

/**
 * Totals for the checked cards. Unknown ids (sold, removed) are ignored.
 * Without `inView`: over all cards. With `inView` (V2b top bar, the current filter's list): no card ticked -> totals of
 * every card in view (`selecting` false); one or more ticked -> totals of the ticked cards in view only, and `hidden`
 * counts the ticked cards the filter hides (not added). Every tick hidden -> totals of the filter again (`selecting` false),
 * `hidden` still set so the bar notes them (coordinator decision, V2b review).
 */
export function selectionTotals(cards: ScenarioCard[], selected: Iterable<string>, sc: Scenario, inView?: ScenarioCard[]) {
  const ids = new Set(selected);
  const picked = cards.filter((c) => ids.has(c.id));
  if (!inView) return { selecting: picked.length > 0, count: picked.length, hidden: 0, ...vaultTotals(picked, sc) };
  if (!picked.length) return { selecting: false, count: 0, hidden: 0, ...vaultTotals(inView, sc) };
  const view = new Set(inView.map((c) => c.id));
  const shown = picked.filter((c) => view.has(c.id));
  if (!shown.length) return { selecting: false, count: 0, hidden: picked.length, ...vaultTotals(inView, sc) };
  return { selecting: true, count: shown.length, hidden: picked.length - shown.length, ...vaultTotals(shown, sc) };
}

/** Top-bar value label: keeps the Price as context in selection mode ("2 selected · Value if PSA 10"). */
export function totalsLabel(t: { selecting: boolean; count: number }, sc: Scenario): string {
  const base = sc === "now" ? "Value now" : `Value if PSA ${sc}`;
  return t.selecting ? `${t.count} selected · ${base}` : base;
}

/** Hero note under the value: "28 cards with no PSA 10 value", "3 cards with no value"; "" when none are missing. */
export function missingLabel(missing: number, sc: Scenario): string {
  if (missing <= 0) return "";
  return `${missing} ${missing === 1 ? "card" : "cards"} with ${sc === "now" ? "no value" : noGradeValueText(sc)}`;
}

export const toggleSelection =(sel: readonly string[], id: string): string[] =>
  sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];

/** Never throws: anything but an array of strings gives [] or a cleaned, de-duplicated list. */
export function parseSelection(raw: string | null): string[] {
  let o: unknown;
  try { o = raw ? JSON.parse(raw) : null; } catch { return []; }
  if (!Array.isArray(o)) return [];
  return [...new Set(o.filter((x): x is string => typeof x === "string" && x.length > 0))];
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function readStoredSelection(store: Store | undefined | null): string[] {
  try { return store ? parseSelection(store.getItem(SELECTION_KEY)) : []; } catch { return []; }
}

/** Empty list removes the key. Returns false when storage is missing or throws. */
export function writeStoredSelection(store: Store | undefined | null, sel: readonly string[]): boolean {
  if (!store) return false;
  try {
    if (sel.length) store.setItem(SELECTION_KEY, JSON.stringify(sel)); else store.removeItem(SELECTION_KEY);
    return true;
  } catch { return false; }
}

// V5: a sold card's cost is what was paid (purchase + grading fees); sale rows are what it sold for, not cost.
type Row = { kind: string; amount: number | null };

export function splitLedger(ledger: Row[]): { cost: number | null; soldFor: number | null } {
  const paid = ledger.filter((l) => l.kind !== "sale"), sales = ledger.filter((l) => l.kind === "sale");
  /** No rows, or a row whose amount could not be read: the sum is not known. */
  const sum = (rows: Row[]) => rows.reduce<number | null>((s, l) => (s === null || l.amount === null ? null : Math.round((s + l.amount) * 100) / 100), rows.length ? 0 : null);
  return { cost: sum(paid), soldFor: sum(sales) };
}

/** Profit on a sold card: sold price minus cost. Null when either is not known (a pack pull has a $0 cost row). */
export const soldProfit = (c: { cost: number | null; soldFor: number | null }) =>
  c.soldFor === null || c.cost === null ? null : Math.round((c.soldFor - c.cost) * 100) / 100;

/** Over the cards with both a sold price and a cost; `missing` counts the rest. */
export function soldTotals(cards: { cost: number | null; soldFor: number | null }[]) {
  let soldFor = 0, cost = 0, missing = 0;
  for (const c of cards) {
    if (c.soldFor === null || c.cost === null) { missing++; continue; }
    soldFor += c.soldFor; cost += c.cost;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { soldFor: r(soldFor), cost: r(cost), profit: r(soldFor - cost), missing };
}

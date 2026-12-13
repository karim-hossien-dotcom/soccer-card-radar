// V5: a sold card's cost is what was paid (purchase + grading fees); sale rows are what it sold for, not cost.
type Row = { kind: string; amount: number };

export function splitLedger(ledger: Row[]): { cost: number | null; soldFor: number | null } {
  const paid = ledger.filter((l) => l.kind !== "sale"), sales = ledger.filter((l) => l.kind === "sale");
  const sum = (rows: Row[]) => Math.round(rows.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  return { cost: paid.length ? sum(paid) : null, soldFor: sales.length ? sum(sales) : null };
}

/** Profit on a sold card: sold price minus cost (a missing cost counts as $0, e.g. pack pulls). Null when no sale is recorded. */
export const soldProfit = (c: { cost: number | null; soldFor: number | null }) =>
  c.soldFor === null ? null : Math.round((c.soldFor - (c.cost ?? 0)) * 100) / 100;

export function soldTotals(cards: { cost: number | null; soldFor: number | null }[]) {
  let soldFor = 0, cost = 0, missing = 0;
  for (const c of cards) {
    if (c.soldFor === null) { missing++; continue; }
    soldFor += c.soldFor; cost += c.cost ?? 0;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { soldFor: r(soldFor), cost: r(cost), profit: r(soldFor - cost), missing };
}

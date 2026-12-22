/** R5 sales sparkline: the kept sales behind a card's value, as points for an inline SVG polyline. One point per real
 * sale, placed by its date and price. Nothing is interpolated, smoothed or filled in; fewer than two sales = null and
 * the drawer draws nothing. Pure, no dependencies. */

export type SalePoint = { date: string; price: number };
export type Sparkline = {
  /** One [x, y] per sale, oldest first, inside the width x height box (pad kept on every side). */
  points: [number, number][];
  n: number; from: string; to: string; first: number; last: number; low: number; high: number;
};

const DAY = /^\d{4}-\d{2}-\d{2}/;
const dayNo = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`) / 86400_000;

export function salesSparkline(sales: readonly SalePoint[] | null | undefined, width = 300, height = 56, pad = 6): Sparkline | null {
  const good = (sales ?? [])
    .filter((s) => s && typeof s.date === "string" && DAY.test(s.date) && Number.isFinite(dayNo(s.date)) && typeof s.price === "number" && Number.isFinite(s.price) && s.price > 0)
    .map((s, i) => ({ date: s.date.slice(0, 10), price: s.price, i }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.i - b.i);
  if (good.length < 2) return null;
  const d0 = dayNo(good[0]!.date), d1 = dayNo(good[good.length - 1]!.date);
  const prices = good.map((s) => s.price);
  const low = Math.min(...prices), high = Math.max(...prices);
  const w = width - 2 * pad, h = height - 2 * pad;
  const r = (n: number) => Math.round(n * 100) / 100;
  const points = good.map((s, i): [number, number] => [
    // Sales on one day only: spread by order so the line is not a single vertical stroke.
    r(pad + (d1 > d0 ? ((dayNo(s.date) - d0) / (d1 - d0)) * w : (i / (good.length - 1)) * w)),
    r(high > low ? height - pad - ((s.price - low) / (high - low)) * h : height / 2),
  ]);
  return { points, n: good.length, from: good[0]!.date, to: good[good.length - 1]!.date, first: prices[0]!, last: prices[prices.length - 1]!, low, high };
}

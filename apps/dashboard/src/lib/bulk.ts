/**
 * R4: Bulk cards (table "BulkCard", CollX export) in the Vault's "Show" filter. Pure helpers: paging, totals, filters,
 * sort, eBay links, and "Move to Vault". Bulk is outside Vault value, charts, snapshots and the pricing jobs; collxValue is
 * CollX's estimate, never a comp.
 */

export type EbayStatus = "in_lot_draft" | "single_draft" | "live" | "sold" | "held" | "not_listed" | "unknown";

export type BulkRow = {
  id: string; collxId: string; player: string | null; year: string | null; setName: string | null; parallel: string | null;
  cardNumber: string | null; printRun: number | null; isAuto: boolean; sport: string | null; qty: number;
  collxValue: number | null; photoFront: string | null; ebayStatus: EbayStatus; ebayRef: string | null; notes: string | null;
  promotedCardId: string | null;
};

/** Columns the Vault reads (photoBack, team, flags, ebayTitle stay in the table). */
export const BULK_COLS =
  'id, "collxId", player, year, "setName", parallel, "cardNumber", "printRun", "isAuto", sport, qty, "collxValue", "photoFront", "ebayStatus", "ebayRef", notes, "promotedCardId"';

/** PostgREST returns at most 1,000 rows per request: read in pages of this size. */
export const BULK_PAGE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Reads every row with .range(from, to) pages until a short page. */
export async function fetchAllPages<T>(page: (from: number, to: number) => Page<T>, size = BULK_PAGE): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const r = await page(from, from + size - 1);
    if (r.error) throw new Error(r.error.message);
    const rows = r.data ?? [];
    out.push(...rows);
    if (rows.length < size) return out;
  }
}

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const STATUSES: EbayStatus[] = ["in_lot_draft", "single_draft", "live", "sold", "held", "not_listed", "unknown"];

/** DB or fixture row -> BulkRow (numeric columns may arrive as strings). */
export const toBulkRow = (r: Record<string, unknown>): BulkRow => ({
  id: String(r.id), collxId: String(r.collxId ?? ""), player: (r.player as string) ?? null, year: r.year == null ? null : String(r.year),
  setName: (r.setName as string) ?? null, parallel: (r.parallel as string) ?? null, cardNumber: r.cardNumber == null ? null : String(r.cardNumber),
  printRun: num(r.printRun), isAuto: r.isAuto === true, sport: (r.sport as string) ?? null, qty: Math.max(1, Number(r.qty) || 1),
  collxValue: num(r.collxValue), photoFront: (r.photoFront as string) ?? null,
  ebayStatus: STATUSES.includes(r.ebayStatus as EbayStatus) ? (r.ebayStatus as EbayStatus) : "unknown",
  ebayRef: r.ebayRef == null ? null : String(r.ebayRef), notes: (r.notes as string) ?? null,
  promotedCardId: (r.promotedCardId as string) ?? null,
});

/** Row value shown in the "CollX" column: qty x collxValue (null when CollX has no value). */
export const lineValue = (r: Pick<BulkRow, "qty" | "collxValue">) => (r.collxValue === null ? null : r.qty * r.collxValue);

/** Top bar in Bulk mode: "N cards · X CollX value" for the rows in the filter. */
export function bulkTotals(rows: readonly Pick<BulkRow, "qty" | "collxValue">[]): { cards: number; value: number } {
  let cards = 0, value = 0;
  for (const r of rows) {
    cards += r.qty;
    value += lineValue(r) ?? 0;
  }
  return { cards, value: Math.round(value * 100) / 100 };
}

export type BulkFilter = "all" | "in_lot_draft" | "single_draft" | "live" | "held" | "not_listed";
export const BULK_FILTERS: [BulkFilter, string][] = [
  ["all", "All"], ["in_lot_draft", "In lot draft"], ["single_draft", "Single"], ["live", "Live"], ["held", "Held"], ["not_listed", "Not listed"],
];
export const EBAY_LABEL: Record<EbayStatus, string> = {
  in_lot_draft: "In lot draft", single_draft: "Single draft", live: "Live", sold: "Sold", held: "Held", not_listed: "Not listed", unknown: "Unknown",
};

/** One-line card text: "2018 Test Set · Gold · #12 · /99 · AUTO" (player shown separately). */
export function bulkCardText(r: BulkRow, withAuto = true): string {
  return [
    [r.year, r.setName].filter(Boolean).join(" "),
    r.parallel && r.parallel.toLowerCase() !== "base" ? r.parallel : null,
    r.cardNumber ? `#${r.cardNumber.replace(/^#/, "")}` : null,
    r.printRun ? `/${r.printRun}` : null,
    withAuto && r.isAuto ? "AUTO" : null,
  ].filter(Boolean).join(" · ");
}

export function bulkMatches(r: BulkRow, filter: BulkFilter, q: string): boolean {
  if (r.promotedCardId) return false; // moved to the Vault: hidden
  if (filter !== "all" && r.ebayStatus !== filter) return false;
  const needle = q.trim().toLowerCase();
  return !needle || `${r.player ?? ""} ${bulkCardText(r)} ${r.notes ?? ""} ${r.ebayRef ?? ""} ${r.collxId}`.toLowerCase().includes(needle);
}

export type BulkSortKey = "photo" | "card" | "qty" | "collx" | "ebay" | "notes";
const SORT: Record<BulkSortKey, (r: BulkRow) => string | number> = {
  photo: (r) => (r.photoFront ? 1 : 0),
  card: (r) => `${r.player ?? ""} ${bulkCardText(r)}`.toLowerCase(),
  qty: (r) => r.qty,
  collx: (r) => lineValue(r) ?? -1,
  ebay: (r) => STATUSES.indexOf(r.ebayStatus),
  notes: (r) => (r.notes ?? "").toLowerCase(),
};
/** Sorted copy; ties keep CollX id order so the list is stable. */
export function sortBulk(rows: readonly BulkRow[], key: BulkSortKey, dir: "asc" | "desc"): BulkRow[] {
  const k = SORT[key], m = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = k(a), y = k(b);
    return (x < y ? -1 : x > y ? 1 : 0) * m || a.collxId.localeCompare(b.collxId);
  });
}

/** eBay link for a row: drafts -> Seller Hub drafts, live -> the item page (numeric item ids only). */
export function ebayHref(r: Pick<BulkRow, "ebayStatus" | "ebayRef">): string | null {
  if (!r.ebayRef) return null;
  if (r.ebayStatus === "in_lot_draft" || r.ebayStatus === "single_draft") return "https://www.ebay.com/sh/lst/drafts";
  if (r.ebayStatus === "live" && /^\d{6,15}$/.test(r.ebayRef.trim())) return `https://www.ebay.com/itm/${r.ebayRef.trim()}`;
  return null;
}

/** The raw Card row "Move to Vault" inserts. No cost and no value: the weekly prices job prices it. */
export type NewVaultCard = {
  status: "raw"; item: string; player: string | null; year: string | null; setName: string | null; cardNumber: string | null;
  parallel: string | null; printRun: number | null; isAuto: boolean; qty: number; photoSourceFront: string | null;
  notes: string; dateAdded: string; sport?: "soccer" | "basketball";
};

export function cardFromBulk(r: BulkRow, today: string): NewVaultCard {
  const item = [r.year, r.setName, r.cardNumber ? `#${r.cardNumber.replace(/^#/, "")}` : null, r.player, r.parallel && r.parallel.toLowerCase() !== "base" ? r.parallel : null]
    .filter(Boolean).join(" ").replace(/\s+/g, " ").trim().toUpperCase();
  const sport = r.sport === "soccer" || r.sport === "basketball" ? r.sport : undefined; // other sports: Card's default
  return {
    status: "raw", item: item || `COLLX ${r.collxId}`, player: r.player, year: r.year, setName: r.setName, cardNumber: r.cardNumber,
    parallel: r.parallel, printRun: r.printRun, isAuto: r.isAuto, qty: r.qty, photoSourceFront: r.photoFront,
    notes: `from CollX ${r.collxId}`, dateAdded: today, ...(sport ? { sport } : {}),
  };
}

/** Storage for "Move to Vault" (Supabase in the app, the fixture file in UAT, an in-memory fake in tests). */
export interface PromoteStore {
  getBulk(id: string): Promise<BulkRow | null>;
  insertCard(card: NewVaultCard): Promise<string>;
  /** Sets promotedCardId only while it is null; false when another click got there first. */
  claimBulk(bulkId: string, cardId: string): Promise<boolean>;
  deleteCard(cardId: string): Promise<void>;
}

/** Inserts one raw Card and links it; a second click (or a concurrent one) is a no-op that returns the same card. */
export async function promoteBulk(db: PromoteStore, bulkId: string, today: string): Promise<{ cardId: string; created: boolean }> {
  const b = await db.getBulk(bulkId);
  if (!b) throw new Error("bulk row not found");
  if (b.promotedCardId) return { cardId: b.promotedCardId, created: false };
  const cardId = await db.insertCard(cardFromBulk(b, today));
  if (await db.claimBulk(b.id, cardId)) return { cardId, created: true };
  await db.deleteCard(cardId); // lost the race: undo our insert, return the winner's card
  const again = await db.getBulk(bulkId);
  return { cardId: again?.promotedCardId ?? cardId, created: false };
}

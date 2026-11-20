import { supabase } from "@soccer-card-radar/db";
import { valueCard, configFromAssumptions, snipeMaxBid, snipeConfigFromAssumptions, isRare, compGuardPolicy, type CardStatus, type Decision } from "@soccer-card-radar/shared";
import { weekOf, toSnapshotRows, changedRows, weeklyTotals, cardTrends, type SnapshotRow, type WeekTotal, type CardTrend } from "./snapshot";
import { byRecency, vaultComp, marketComp, valueTag, maxBidInputs, isSaleComp, OWNER_SET, type VaultComp } from "@/lib/vault-comp";
import { valueEst, toCompRow, isMissingColumn, COMP_COLS, COMP_COLS_LEGACY, type ValueEst } from "@/lib/value-est";
import { toSport, type Sport } from "@/lib/vault-filter";
import { isMissingTable, type CompSaleRow } from "@/lib/comp-evidence";
import { fetchAll } from "@/lib/fetch-all";

export type CompRow = VaultComp;

export type CollectionCard = {
  id: string;
  status: CardStatus;
  sport: Sport; // V2: 'soccer' | 'basketball'
  item: string;
  player: string;
  gradeLabel: string; // "PSA 10", "BGS 9.5", "Raw"
  cert: string | null;
  qty: number;
  dateAdded: string | null;
  imagePath: string | null;
  photoSourceFront: string | null;
  notes: string | null;
  submissionId: string | null;
  cost: number | null;
  valueNow: number | null;
  valueEst: ValueEst | null; // TB2: range/confidence/method when valueNow is an estimate
  psa10: number | null;
  psa9: number | null;
  psa8: number | null;
  net10: number | null;
  net9: number | null;
  net8: number | null;
  decision: Decision | null;
  maxBid: number | null;
  comps: CompRow[];
  compGrade: string; // grade the current value is priced at ("raw" for raw / at PSA)
  compAsOf: string | null; // date of the comp behind valueNow
  stale: boolean; // compAsOf older than STALE_DAYS (or no comp)
  pop: PopRow | null; // latest PSA population for this card's spec
  rare: { rare: boolean; why: string[] }; // R3: print run <= 10, dual 10, or pop at grade <= 3
  valueTag: "Your value" | "No market" | null; // R3: the comp behind valueNow is owner_set / no_market
  market: number | null; // R3: newest sale median beside Karim's own value (valueTag "Your value"), else null
  ledger: { kind: string; amount: number; occurredOn: string | null; source: string | null }[];
};

export const STALE_DAYS = 14;
export type PopRow = { asOf: string; total: number | null; gem10: number | null; pop9: number | null; gemRate: number | null };

type CardRow = {
  id: string; status: CardStatus; item: string; player: string | null; grader: string | null; grade: string | null;
  cert: string | null; qty: number; submissionId: string | null; dateAdded: string | null; imagePath: string | null; notes: string | null;
  sport?: string | null; // V2; fixtures may omit it (reads as soccer)
  photoSourceFront?: string | null; // full photo of this copy for grading (seller's listing photo); imagePath is the card-only crop
  printRun?: number | null;
  autoGrade?: number | string | null; // R3: absent until 20261120b_card_auto_grade.sql is applied (select("*") tolerates that)
};
export type RawRows = {
  cards: CardRow[];
  comps: ({ cardId: string } & CompRow)[];
  ledger: { cardId: string | null; kind: string; amount: number; occurredOn: string | null; source: string | null }[];
  assumptions: { key: string; value: number }[];
  snapshots: SnapshotRow[];
  pops?: ({ cardId: string } & PopRow)[];
  compSales?: CompSaleRow[]; // V3a fixture only; the live app reads CompSale per card (fetchCompSales)
};

export type CollectionData = { cards: CollectionCard[]; weeks: WeekTotal[]; trends: Record<string, CardTrend>; thisWeek: string };

export const fixtureMode = () => !!process.env.COLLECTION_FIXTURE && process.env.NODE_ENV !== "production";

export async function fetchRows(): Promise<RawRows> {
  // Local UAT without database access: COLLECTION_FIXTURE=path/to/collection.json (ignored in production).
  if (fixtureMode()) {
    const { readFile } = await import("node:fs/promises");
    const rows = JSON.parse(await readFile(process.env.COLLECTION_FIXTURE!, "utf8")) as RawRows;
    return { ...rows, snapshots: rows.snapshots ?? [], pops: rows.pops ?? [] };
  }
  const since = new Date(Date.now() - 13 * 7 * 86400_000).toISOString().slice(0, 10);
  const [cards, comps, ledger, assumptions, snapshots, pops] = await Promise.all([
    fetchAll((a, b) => supabase.from("Card").select("*").order("id").range(a, b)),
    fetchComps(),
    fetchAll((a, b) => supabase.from("LedgerEntry").select('"cardId", kind, amount, "occurredOn", source').order("id").range(a, b)),
    supabase.from("Assumption").select("key, value"),
    fetchAll((a, b) => supabase.from("CardValueSnapshot").select('"cardId", week, status, "valueNow", psa10, psa9, psa8, cost').gte("week", since).order("cardId").order("week").range(a, b)),
    supabase.from("CardPop").select('"cardId", "asOf", total, gem10, pop9, "gemRate"'),
  ]);
  for (const r of [cards, comps, ledger, assumptions, snapshots, pops]) if (r.error) throw new Error(r.error.message);
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    cards: cards.data ?? [], comps: comps.data ?? [], ledger: ledger.data ?? [], assumptions: assumptions.data ?? [],
    pops: (pops.data ?? []).map((r) => ({ ...r, gemRate: num(r.gemRate) })),
    snapshots: (snapshots.data ?? []).map((r) => ({ ...r, valueNow: num(r.valueNow), psa10: num(r.psa10), psa9: num(r.psa9), psa8: num(r.psa8), cost: num(r.cost) })),
  } as RawRows;
}

/** TB2: tolerant read. Until 20261103b_card_comp_range.sql is applied the range columns are missing: read without them. */
async function fetchComps() {
  const r = await fetchAll((a, b) => supabase.from("CardComp").select(COMP_COLS).order("id").range(a, b));
  if (!r.error || !isMissingColumn(r.error)) return r;
  return fetchAll((a, b) => supabase.from("CardComp").select(COMP_COLS_LEGACY).order("id").range(a, b));
}

/** Loads the collection and records this week's value snapshot (A5): only changed rows are written. */
export async function loadCollection(now: Date = new Date()): Promise<CollectionData> {
  const rows = await fetchRows();
  const cards = buildCollection(rows, now);
  const thisWeek = weekOf(now);
  const current = toSnapshotRows(cards, thisWeek);
  const changed = changedRows(current, rows.snapshots.filter((r) => r.week === thisWeek));
  if (changed.length && !fixtureMode()) {
    const { error } = await supabase.from("CardValueSnapshot").upsert(changed, { onConflict: "cardId,week" });
    if (error) console.error("snapshot upsert failed:", error.message);
  }
  const all = [...rows.snapshots.filter((r) => r.week !== thisWeek), ...current];
  return { cards, weeks: weeklyTotals(all), trends: cardTrends(all), thisWeek };
}

export function buildCollection(rows: RawRows, now: Date = new Date()): CollectionCard[] {
  const staleBefore = new Date(now.getTime() - STALE_DAYS * 86400_000).toISOString().slice(0, 10);
  const popBy = new Map<string, PopRow>();
  for (const { cardId, ...p } of rows.pops ?? []) if (!popBy.has(cardId) || popBy.get(cardId)!.asOf < p.asOf) popBy.set(cardId, p);
  const assumptions = Object.fromEntries(rows.assumptions.map((a) => [a.key, Number(a.value)]));
  const cfg = configFromAssumptions(assumptions);
  const snipeCfg = snipeConfigFromAssumptions(assumptions);

  const compsBy = new Map<string, CompRow[]>();
  for (const c of rows.comps) {
    const list = compsBy.get(c.cardId) ?? [];
    list.push(toCompRow(c));
    compsBy.set(c.cardId, list);
  }
  const ledgerBy = new Map<string, CollectionCard["ledger"]>();
  for (const l of rows.ledger) {
    if (!l.cardId) continue;
    const list = ledgerBy.get(l.cardId) ?? [];
    list.push({ kind: l.kind, amount: Number(l.amount), occurredOn: l.occurredOn, source: l.source });
    ledgerBy.set(l.cardId, list);
  }

  return rows.cards.map((card) => {
    const comps = compsBy.get(card.id) ?? [];
    const ledger = ledgerBy.get(card.id) ?? [];
    const gradeLabel = card.grader && card.grade ? `${card.grader} ${card.grade}` : card.status === "at_grader" ? "At PSA" : "Raw";
    const curGrade = card.grader && card.grade ? `${card.grader} ${card.grade}` : "raw";
    const at = (grade: string) => vaultComp(comps.filter(isSaleComp), grade)?.price ?? null;

    const nowComp = vaultComp(comps, curGrade);
    const valueNow = nowComp?.price ?? null;
    const compAsOf = nowComp?.asOf ?? null;
    const cost = ledger.length ? ledger.reduce((s, l) => s + l.amount, 0) : null;
    const sales = { psa10: at("PSA 10"), psa9: at("PSA 9"), psa8: at("PSA 8"), raw: at("raw") };
    const v = valueCard({ status: card.status, item: card.item, cost, valueUsed: valueNow, comps: sales }, cfg);
    const pop = popBy.get(card.id) ?? null;
    // R3: pop at the card's own grade, when the job has it (PSA 10 -> gem10, PSA 9 -> pop9).
    const popAt = card.grader === "PSA" ? (card.grade === "10" ? pop?.gem10 : card.grade === "9" ? pop?.pop9 : null) : null;
    const num = (x: unknown) => (x === null || x === undefined || x === "" ? null : Number(x));
    // C5: same max bid as the Snipe board. Inputs follow the Vault value per grade (vaultComp rule; no band/multiple
    // estimates: no guesses). Pop rates when known, otherwise assumed rates.
    const maxBid = snipeMaxBid({
      ...maxBidInputs(comps),
      popTotal: pop?.total ?? null, pop9: pop?.pop9 ?? null, pop10: pop?.gem10 ?? null, printRun: null, ssp: false,
    }, snipeCfg);

    return {
      id: card.id,
      status: card.status,
      sport: toSport(card.sport),
      item: card.item,
      player: card.player ?? "Unknown",
      gradeLabel,
      cert: card.cert,
      qty: card.qty,
      dateAdded: card.dateAdded,
      imagePath: card.imagePath,
      photoSourceFront: card.photoSourceFront ?? null,
      notes: card.notes,
      submissionId: card.submissionId,
      cost,
      valueNow,
      valueEst: valueEst(nowComp),
      ...v,
      maxBid,
      comps: [...comps].sort(byRecency),
      compGrade: curGrade,
      compAsOf,
      stale: !compAsOf || compAsOf < staleBefore,
      pop,
      rare: isRare({ printRun: num(card.printRun), autoGrade: num(card.autoGrade), grade: card.grade, pop: popAt ?? null }),
      valueTag: valueTag(nowComp),
      market: nowComp?.source === OWNER_SET ? marketComp(comps, curGrade)?.price ?? null : null,
      ledger,
    };
  });
}

const SALE_COLS = '"compId", date, price, title, source, url, kept, "rejectReason"';

/**
 * V3a: CompSale rows for one card's comps (lazy, per drawer open: not in loadCollection, which would grow with the
 * table). Table missing (before 20261112b_comp_sale.sql) -> [].
 */
export async function fetchCompSales(cardId: string): Promise<CompSaleRow[]> {
  if (fixtureMode()) {
    const { readFile } = await import("node:fs/promises");
    const rows = JSON.parse(await readFile(process.env.COLLECTION_FIXTURE!, "utf8")) as RawRows & { comps: { cardId: string; id?: number }[] };
    const ids = new Set(rows.comps.filter((c) => c.cardId === cardId && c.id != null).map((c) => Number(c.id)));
    return (rows.compSales ?? []).filter((s) => ids.has(Number(s.compId)));
  }
  const comps = await supabase.from("CardComp").select("id").eq("cardId", cardId);
  if (comps.error) throw new Error(comps.error.message);
  const ids = (comps.data ?? []).map((c) => c.id);
  if (ids.length === 0) return [];
  const r = await supabase.from("CompSale").select(SALE_COLS).in("compId", ids);
  if (r.error) {
    if (isMissingTable(r.error)) return [];
    throw new Error(r.error.message);
  }
  return ((r.data ?? []) as unknown as CompSaleRow[]).map((s) => ({ ...s, compId: Number(s.compId), price: Number(s.price) }));
}

export type NewComp = { cardId: string; grade: string; price: number; sampleSize: number; asOf: string };

/** A4: manual Card Ladder entry. Idempotent per (card, grade, source, date): re-saving the same day overwrites. */
export async function saveComps(rows: NewComp[]): Promise<number> {
  const recs = rows.map((r) => ({ ...r, method: "median", source: "cardladder_manual" }));
  if (fixtureMode()) {
    const { readFile, writeFile } = await import("node:fs/promises");
    const f = process.env.COLLECTION_FIXTURE!;
    const data = JSON.parse(await readFile(f, "utf8")) as RawRows;
    const key = (c: { cardId: string; grade: string; source: string; asOf: string }) => `${c.cardId}|${c.grade}|${c.source}|${c.asOf}`;
    const keys = new Set(recs.map(key));
    data.comps = [...data.comps.filter((c) => !keys.has(key(c))), ...recs];
    await writeFile(f, JSON.stringify(data));
    return recs.length;
  }
  const { error } = await supabase.from("CardComp").upsert(recs, { onConflict: "cardId,grade,source,asOf" });
  if (error) throw new Error(error.message);
  return recs.length;
}

export type OwnerValue = { cardId: string; grade: string; price: number; note: string; asOf: string };

/**
 * R3 "Set value": Karim's own value for the card's grade. CardComp source owner_set, sampleSize 0,
 * method "Karim set <date>: <note>". Passes comp-guard first. Same card+grade+day overwrites (unique key).
 */
export async function saveOwnerValue(v: OwnerValue): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  const method = `Karim set ${v.asOf}${v.note ? `: ${v.note}` : ""}`;
  const rec = { cardId: v.cardId, grade: v.grade, price: v.price, sampleSize: 0, method, source: OWNER_SET, asOf: v.asOf };
  const guard = compGuardPolicy({ now: new Date(), card: {}, proposed: { ...rec, low: null, high: null, confidence: null }, sales: [] });
  if (!guard.ok) return { ok: false, errors: guard.errors.map((e) => e.message) };
  if (fixtureMode()) {
    const { readFile, writeFile } = await import("node:fs/promises");
    const f = process.env.COLLECTION_FIXTURE!;
    const data = JSON.parse(await readFile(f, "utf8")) as RawRows;
    if (!data.cards.some((c) => c.id === v.cardId)) return { ok: false, errors: ["unknown card"] };
    const same = (c: { cardId: string; grade: string; source: string; asOf: string }) =>
      c.cardId === rec.cardId && c.grade === rec.grade && c.source === rec.source && c.asOf === rec.asOf;
    const id = Math.max(0, ...data.comps.map((c) => Number(c.id) || 0)) + 1;
    data.comps = [...data.comps.filter((c) => !same(c)), { id, ...rec }];
    await writeFile(f, JSON.stringify(data));
    return { ok: true };
  }
  const { error } = await supabase.from("CardComp").upsert(rec, { onConflict: "cardId,grade,source,asOf" });
  if (error) return { ok: false, errors: [error.message] };
  return { ok: true };
}

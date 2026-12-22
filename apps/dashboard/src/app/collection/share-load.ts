import { supabase } from "@soccer-card-radar/db";
import { fixtureMode } from "./load";
import { readMatchday } from "./matchday-load";
import { matchdayFor } from "@/lib/matchday";
import { isMissingColumn } from "@/lib/value-est";
import { toShareCard, type Pop, type ShareCard } from "@/lib/squad";

/** R2 share card: one card's identity, grade, kit number and population. Read-only, and it selects no price, cost,
 * value, ledger, note or cert column, so none can reach the page. Unknown id, bad id or a sold card = null (404). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CARD_COLS_LEGACY = 'id, status, item, player, grader, grade, "imagePath"';
const CARD_COLS = `${CARD_COLS_LEGACY}, "isAuto", "autoGrade", "printRun", protected`;
const POP_COLS = '"asOf", total, gem10, pop9, "gemRate", source';

type Row = Parameters<typeof toShareCard>[0];

async function readCard(id: string): Promise<{ row: Row; pop: Pop | null; protectedKnown: boolean } | null> {
  if (fixtureMode()) {
    const { readFile } = await import("node:fs/promises");
    const data = JSON.parse(await readFile(process.env.COLLECTION_FIXTURE!, "utf8")) as { cards: Row[]; pops?: (Pop & { cardId: string })[] };
    const row = data.cards.find((c) => c.id === id);
    if (!row) return null;
    const pop = (data.pops ?? []).filter((p) => p.cardId === id).sort((a, b) => b.asOf.localeCompare(a.asOf))[0] ?? null;
    return { row, pop, protectedKnown: true };
  }
  // Tolerant read (as TB2 does): if isAuto, autoGrade, printRun or protected is missing on the table, read without them.
  // The fallback cannot see Card.protected, so the share card then shows no buy-or-trade line at all (fail closed).
  let protectedKnown = true;
  let card = await supabase.from("Card").select(CARD_COLS).eq("id", id).maybeSingle<Row>();
  if (card.error && isMissingColumn(card.error)) { protectedKnown = false; card = await supabase.from("Card").select(CARD_COLS_LEGACY).eq("id", id).maybeSingle<Row>(); }
  if (card.error) throw new Error(card.error.message);
  if (!card.data) return null;
  const pops = await supabase.from("CardPop").select(POP_COLS).eq("cardId", id).order("asOf", { ascending: false }).limit(1);
  if (pops.error) throw new Error(pops.error.message);
  const p = pops.data?.[0];
  return { row: card.data, protectedKnown, pop: p ? { ...p, gemRate: p.gemRate === null || p.gemRate === undefined ? null : Number(p.gemRate) } as Pop : null };
}

export async function loadShareCard(id: string): Promise<ShareCard | null> {
  if (!UUID.test(id)) return null;
  const [found, matchday] = await Promise.all([readCard(id), readMatchday()]);
  if (!found) return null;
  return toShareCard(found.row, found.pop, matchdayFor(matchday, found.row.player)?.kitNumber ?? null, found.protectedKnown);
}

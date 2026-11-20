import { randomUUID } from "node:crypto";
import { supabase } from "@soccer-card-radar/db";
import { BULK_COLS, fetchAllPages, toBulkRow, type BulkRow, type PromoteStore } from "@/lib/bulk";
import { isMissingTable } from "@/lib/comp-evidence";
import { fixtureMode } from "./load";

type Fixture = { cards: Record<string, unknown>[]; bulkCards?: Record<string, unknown>[] };
const readFixture = async (): Promise<Fixture> => {
  const { readFile } = await import("node:fs/promises");
  return JSON.parse(await readFile(process.env.COLLECTION_FIXTURE!, "utf8")) as Fixture;
};
const writeFixture = async (data: Fixture) => {
  const { writeFile } = await import("node:fs/promises");
  await writeFile(process.env.COLLECTION_FIXTURE!, JSON.stringify(data));
};

/**
 * R4: BulkCard rows not yet moved to the Vault, read in .range() pages (PostgREST returns at most 1,000 rows per
 * request). Fixture mode pages through the fixture's bulkCards the same way. Table missing -> [].
 */
export async function fetchBulk(): Promise<BulkRow[]> {
  if (fixtureMode()) {
    const rows = ((await readFixture()).bulkCards ?? []).filter((r) => !r.promotedCardId);
    return (await fetchAllPages((from, to) => Promise.resolve({ data: rows.slice(from, to + 1), error: null }))).map(toBulkRow);
  }
  try {
    const rows = await fetchAllPages((from, to) =>
      supabase.from("BulkCard").select(BULK_COLS).is("promotedCardId", null).order("collxId").range(from, to) as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string; code?: string } | null }>,
    );
    return rows.map(toBulkRow);
  } catch (e) {
    if (isMissingTable({ message: (e as Error).message })) return [];
    throw e;
  }
}

/** R4 "Move to Vault" storage: Supabase, or the fixture file in local UAT. */
export function promoteStore(): PromoteStore {
  if (fixtureMode()) {
    return {
      getBulk: async (id) => {
        const r = ((await readFixture()).bulkCards ?? []).find((b) => b.id === id);
        return r ? toBulkRow(r) : null;
      },
      insertCard: async (card) => {
        const data = await readFixture();
        const id = randomUUID();
        data.cards.push({ id, cert: null, submissionId: null, imagePath: null, grader: null, grade: null, sport: "soccer", ...card });
        await writeFixture(data);
        return id;
      },
      claimBulk: async (bulkId, cardId) => {
        const data = await readFixture();
        const r = (data.bulkCards ?? []).find((b) => b.id === bulkId);
        if (!r || r.promotedCardId) return false;
        r.promotedCardId = cardId;
        await writeFixture(data);
        return true;
      },
      deleteCard: async (cardId) => {
        const data = await readFixture();
        data.cards = data.cards.filter((c) => c.id !== cardId);
        await writeFixture(data);
      },
    };
  }
  return {
    getBulk: async (id) => {
      const r = await supabase.from("BulkCard").select(BULK_COLS).eq("id", id).maybeSingle();
      if (r.error) throw new Error(r.error.message);
      return r.data ? toBulkRow(r.data as unknown as Record<string, unknown>) : null;
    },
    insertCard: async (card) => {
      const r = await supabase.from("Card").insert(card).select("id").single();
      if (r.error) throw new Error(r.error.message);
      return r.data.id;
    },
    claimBulk: async (bulkId, cardId) => {
      const r = await supabase.from("BulkCard").update({ promotedCardId: cardId, updatedAt: new Date().toISOString() })
        .eq("id", bulkId).is("promotedCardId", null).select("id");
      if (r.error) throw new Error(r.error.message);
      return (r.data ?? []).length === 1;
    },
    deleteCard: async (cardId) => {
      const r = await supabase.from("Card").delete().eq("id", cardId);
      if (r.error) throw new Error(r.error.message);
    },
  };
}

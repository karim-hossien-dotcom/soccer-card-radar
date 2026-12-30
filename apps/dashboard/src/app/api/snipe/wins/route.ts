import { NextResponse } from "next/server";
import { supabase } from "@soccer-card-radar/db";
import { requireAdmin } from "@/lib/admin";
import { parseOrders, plan, cardFromTitle, playerFromTitle, nyDate, type OrderLine, type PricedLine } from "@/lib/won";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Day after the last eBay purchase in the Vault (workbook import, 2026-10-15). Paid purchases from here on are logged
 *  automatically; older ones not in the Vault need the owner's confirmation (POST ?import=). */
const LOG_FROM = "2026-10-16";

/** eBay Trading API GetOrders as buyer, all pages. Reads only. eBay allows up to 90 days back. */
async function orders(days: number): Promise<OrderLine[]> {
  const token = process.env.EBAY_USER_TOKEN;
  if (!token) throw new Error("EBAY_USER_TOKEN is not set");
  const to = new Date(), from = new Date(to.getTime() - days * 86_400_000);
  const lines: OrderLine[] = [];
  for (let page = 1; page <= 10; page++) {
    const body = `<?xml version="1.0" encoding="utf-8"?><GetOrdersRequest xmlns="urn:ebay:apis:eBLBaseComponents"><RequesterCredentials><eBayAuthToken>${token}</eBayAuthToken></RequesterCredentials><OrderRole>Buyer</OrderRole><CreateTimeFrom>${from.toISOString()}</CreateTimeFrom><CreateTimeTo>${to.toISOString()}</CreateTimeTo><Pagination><EntriesPerPage>100</EntriesPerPage><PageNumber>${page}</PageNumber></Pagination></GetOrdersRequest>`;
    const res = await fetch("https://api.ebay.com/ws/api.dll", {
      method: "POST", body,
      headers: { "Content-Type": "text/xml", "X-EBAY-API-COMPATIBILITY-LEVEL": "1349", "X-EBAY-API-CALL-NAME": "GetOrders", "X-EBAY-API-SITEID": "0" },
    });
    const xml = await res.text();
    const ack = xml.match(/<Ack>(\w+)<\/Ack>/)?.[1];
    if (!res.ok || (ack !== "Success" && ack !== "Warning")) throw new Error(`eBay GetOrders failed: ${xml.match(/<ShortMessage>(.*?)<\/ShortMessage>/)?.[1] ?? res.status}`);
    lines.push(...parseOrders(xml));
    if (page >= Number(xml.match(/<TotalNumberOfPages>(\d+)<\/TotalNumberOfPages>/)?.[1] ?? 1)) break;
  }
  return lines;
}

type Mode = { write: boolean; days: number; importIds?: Set<string> };

async function run({ write, days, importIds }: Mode) {
  const lines = await orders(days);
  const [l, c] = await Promise.all([
    supabase.from("LedgerEntry").select('ref, amount, "occurredOn"').eq("source", "ebay").eq("kind", "purchase"),
    supabase.from("Card").select("player"),
  ]);
  for (const r of [l, c]) if (r.error) throw new Error(r.error.message);
  const ledger = l.data ?? [];
  const lineRef = /^\d+-\d+$/;
  const p = plan(
    lines,
    new Set(ledger.map((x) => x.ref as string)),
    ledger.filter((x) => !lineRef.test(String(x.ref ?? ""))).map((x) => ({ amount: Number(x.amount), occurredOn: x.occurredOn as string | null })),
    LOG_FROM,
  );
  const known = (c.data ?? []).map((x) => x.player).filter((x): x is string => !!x);

  const describe = (line: PricedLine) => ({ line, f: cardFromTitle(line.title), player: playerFromTitle(line.title, known) });
  // Backfill import: only lines that are in the review list right now (paid, not already in the Vault).
  // Sealed product is never in cards or review (plan puts it in p.skipped), so it is never inserted.
  const toWrite = importIds ? p.review.filter((r) => importIds.has(r.lineItemId)).map(describe) : p.cards.map(describe);

  if (write) {
    for (const { line, f, player } of toWrite) {
      const card = await supabase.from("Card").insert({
        status: f.status, item: line.title, player, year: f.year, printRun: f.printRun,
        grader: f.grader, grade: f.grade, qty: 1, dateAdded: nyDate(line.boughtAt),
        notes: `Added from eBay order ${line.orderId}, item ${line.itemId}. Cost = price + shipping + tax.`,
      }).select("id").single();
      if (card.error) throw new Error(card.error.message);
      const led = await supabase.from("LedgerEntry").insert({ cardId: card.data.id, kind: "purchase", amount: line.cost, occurredOn: nyDate(line.boughtAt), source: "ebay", ref: line.lineItemId });
      if (led.error) {
        // A card without its cost would look free, and the next run would add it again: take it back out.
        const undo = await supabase.from("Card").delete().eq("id", card.data.id);
        throw new Error(undo.error ? `${led.error.message}; card ${card.data.id} was added without its cost and could not be removed: ${undo.error.message}` : led.error.message);
      }
    }
  }
  const row = (x: ReturnType<typeof describe>) => ({ lineItemId: x.line.lineItemId, date: nyDate(x.line.boughtAt), cost: x.line.cost, player: x.player, status: x.f.status, title: x.line.title });
  return {
    status: write ? "done" : "dry-run", days, orderLines: lines.length,
    [importIds ? "imported" : "newCards"]: toWrite.map(row),
    alreadyInVault: p.matched.length,
    needsReview: importIds ? undefined : p.review.map((r) => row(describe(r))),
    costUnknown: p.costUnknown.map((l) => ({ lineItemId: l.lineItemId, date: nyDate(l.boughtAt), title: l.title, reason: "eBay gave no readable US dollar price, shipping or tax: add this card by hand" })),
    skippedSealed: p.skipped.map((l) => ({ lineItemId: l.lineItemId, date: nyDate(l.boughtAt), cost: l.cost, title: l.title, reason: "sealed product: not added to the Vault" })),
  };
}

const fail = (e: unknown) => NextResponse.json({ status: "failed", error: (e as Error).message }, { status: 502 });

/**
 * POST (admin token):
 *   ?dry=1           preview, 90 days: new cards and older purchases not in the Vault (needsReview)
 *   ?import=id,id    add those needsReview lines (OrderLineItemIDs) to the Vault; nothing else is written
 *   (no params)      log new paid purchases from the last 30 days
 */
export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const q = new URL(req.url).searchParams;
  const ids = q.get("import");
  try {
    if (ids) return NextResponse.json(await run({ write: true, days: 90, importIds: new Set(ids.split(",").map((s) => s.trim()).filter(Boolean)) }));
    return NextResponse.json(await run({ write: q.get("dry") !== "1", days: q.get("dry") === "1" ? 90 : 30 }));
  } catch (e) { return fail(e); }
}

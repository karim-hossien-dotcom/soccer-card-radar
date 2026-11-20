import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { promoteBulk } from "@/lib/bulk";
import { promoteStore } from "@/app/collection/bulk-load";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** R4 "Move to Vault": one raw Card from a BulkCard row, then BulkCard.promotedCardId. Repeat clicks are no-ops. */
export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof b?.id !== "string" || !UUID.test(b.id)) return NextResponse.json({ error: "id must be a uuid" }, { status: 400 });
  try {
    return NextResponse.json(await promoteBulk(promoteStore(), b.id, new Date().toISOString().slice(0, 10)));
  } catch (e) {
    const msg = (e as Error).message;
    return NextResponse.json({ error: msg }, { status: /not found/.test(msg) ? 404 : 500 });
  }
}

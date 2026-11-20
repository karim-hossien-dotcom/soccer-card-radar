import { NextResponse } from "next/server";
import { GRADE_LABEL_RE } from "@soccer-card-radar/shared";
import { requireAdmin } from "@/lib/admin";
import { saveOwnerValue } from "@/app/collection/load";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** R3 "Set value": Karim's own value for one card at its grade (CardComp source owner_set). Owner auth as every write route. */
export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as { cardId?: unknown; grade?: unknown; price?: unknown; note?: unknown } | null;
  const note = typeof b?.note === "string" ? b.note.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (!b || typeof b.cardId !== "string" || !UUID.test(b.cardId)) return NextResponse.json({ error: "cardId must be a uuid" }, { status: 400 });
  if (typeof b.grade !== "string" || !GRADE_LABEL_RE.test(b.grade)) return NextResponse.json({ error: "grade must be raw or PSA/BGS/SGC/CGC + number" }, { status: 400 });
  if (typeof b.price !== "number" || !(b.price > 0) || b.price >= 1_000_000) return NextResponse.json({ error: "price must be a positive number" }, { status: 400 });
  const asOf = new Date().toISOString().slice(0, 10);
  try {
    const r = await saveOwnerValue({ cardId: b.cardId, grade: b.grade, price: Math.round(b.price * 100) / 100, note, asOf });
    return r.ok ? NextResponse.json({ saved: 1 }) : NextResponse.json({ error: r.errors.join("; ") }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

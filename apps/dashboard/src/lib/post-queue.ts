/**
 * R3: Instagram posting schedule for a card's "On the board" block. The rows are a daily mirror of the posting queue
 * in the "PostQueue" table (written by the social job; the app only reads). Pure: no database, no clock of its own.
 * Nothing is worked out here: the time shown is "whenText" exactly as queued, and "whenAt" (null when the job could
 * not parse a time) is used only to drop past posts and to order the lines.
 */
export type PostRow = {
  id: string; kind: string | null; whenText: string | null; whenAt: string | null;
  cert: string | null; cardId: string | null; status: string | null; use: string | null;
};
export type PostStatus = "approved" | "scheduled" | "pending";
export type PostLine = { id: string; when: string | null; kind: string; status: PostStatus; chip: string };

/** The columns the page reads. No title, caption, card text or media: none of them is shown. */
export const POST_COLS = 'id, kind, "whenText", "whenAt", cert, "cardId", status, use';
export const POST_STATUSES: PostStatus[] = ["approved", "scheduled", "pending"];
export const POST_CHIP: Record<PostStatus, string> = { approved: "Approved", scheduled: "Scheduled", pending: "Waiting for your OK" };
export const POST_MAX = 4;
const DAY_MS = 86400_000;

const text = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const timeOf = (v: unknown) => { const s = text(v); if (!s) return null; const t = Date.parse(s); return Number.isFinite(t) ? t : null; };

/** "Instagram · Story" -> "Story": the part after the first "·" when there is one, else the kind as written. */
export function shortKind(kind: string | null | undefined): string {
  const k = text(kind) ?? "";
  const i = k.indexOf("·");
  return i < 0 ? k : k.slice(i + 1).trim() || k.slice(0, i).trim();
}

/** Ideas are not posts: a kind starting "Idea" or use = 'idea' is never shown. */
export const isIdea = (r: { kind?: string | null; use?: string | null }) => /^idea/i.test(text(r.kind) ?? "") || (text(r.use) ?? "").toLowerCase() === "idea";

/** Rows from a fixture or the database, coerced: anything that is not a row with an id is dropped. */
export function toPostRows(data: unknown): PostRow[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((r) => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    const id = text(o.id);
    return id ? [{ id, kind: text(o.kind), whenText: text(o.whenText), whenAt: text(o.whenAt), cert: text(o.cert), cardId: text(o.cardId), status: text(o.status), use: text(o.use) }] : [];
  });
}

/**
 * The post lines of one card: rows linked by "cardId" or by the card's own cert (exact match), approved, scheduled or
 * pending, not an idea, and not more than a day in the past (a row with no parsed time stays). Ordered by time, rows
 * with no parsed time last, at most four.
 */
export function postLines(card: { id: string; cert?: string | null }, rows: PostRow[], now: Date): PostLine[] {
  const cert = text(card.cert);
  const since = now.getTime() - DAY_MS;
  const seen = new Set<string>();
  const mine: { row: PostRow; at: number | null; status: PostStatus }[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    if (row.cardId !== card.id && !(cert !== null && text(row.cert) === cert)) continue;
    const status = (text(row.status) ?? "").toLowerCase() as PostStatus;
    if (!POST_STATUSES.includes(status) || isIdea(row)) continue;
    const at = timeOf(row.whenAt);
    if (at !== null && at < since) continue;
    const kind = shortKind(row.kind);
    if (!kind && !text(row.whenText)) continue; // nothing to say
    seen.add(row.id);
    mine.push({ row, at, status });
  }
  mine.sort((a, b) => (a.at === null ? (b.at === null ? 0 : 1) : b.at === null ? -1 : a.at - b.at) || a.row.id.localeCompare(b.row.id));
  return mine.slice(0, POST_MAX).map(({ row, status }) => ({ id: row.id, when: text(row.whenText), kind: shortKind(row.kind), status, chip: POST_CHIP[status] }));
}

/** Post lines per card id, for the cards that have any. */
export function postsByCard(cards: { id: string; cert?: string | null }[], rows: PostRow[], now: Date): Record<string, PostLine[]> {
  const out: Record<string, PostLine[]> = {};
  if (rows.length === 0) return out;
  for (const c of cards) { const lines = postLines(c, rows, now); if (lines.length) out[c.id] = lines; }
  return out;
}

/** "Wed Dec 23, 8:00 PM ET · Story"; either part alone when the other is missing. */
export const postText = (l: Pick<PostLine, "when" | "kind">) => [l.when, l.kind].filter(Boolean).join(" · ");

/**
 * Tolerant read: the table may not exist yet (migration not applied) and the schedule is an extra, so any failure
 * (missing table, permission, network, a thrown client error) gives no rows and never an error on the page.
 */
export async function readPostRows(read: () => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>, log: (m: string) => void = () => {}): Promise<PostRow[]> {
  try {
    const r = await read();
    if (r.error) { log(`PostQueue read failed: ${r.error.code ?? ""} ${r.error.message ?? ""}`.trim()); return []; }
    return toPostRows(r.data);
  } catch (e) {
    log(`PostQueue read failed: ${(e as Error)?.message ?? e}`);
    return [];
  }
}

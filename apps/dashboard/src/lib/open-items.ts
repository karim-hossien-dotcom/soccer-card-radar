/**
 * PC3: OpenItem rows (migration 20261112e) for the "Open items (N)" block in Radar home's "Latest runs" panel,
 * plus the upsert rule jobs follow (same rule as the SQL in the migration). Pure: no IO, never throws on bad rows.
 */
export type OpenItemRow = {
  id: string; job: string; cardId: string | null; title: string; reason: string;
  firstSeen: string; lastSeen: string; closedAt: string | null; closedHow: string | null;
};
export type OpenItemView = {
  id: string; job: string; jobLabel: string; cardId: string | null; title: string; reason: string;
  firstSeen: string; ageDays: number; age: string;
};

// Same jobs as the JobRun_job_check (price-audit: independent Sunday price audit, migration 20261112f).
const LABEL: Record<string, string> = { prices: "Prices", players: "Players", photos: "Photos", "price-audit": "Price audit" };
const DAY = 86_400_000;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

/** Whole days since firstSeen (never negative). */
export function ageDays(firstSeen: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - Date.parse(firstSeen)) / DAY));
}
export const ageLabel = (d: number) => `${d} ${d === 1 ? "day" : "days"}`;

/** Open items only (closed drop off), oldest firstSeen first; ties by job then title. Unreadable rows skipped. */
export function openItems(rows: OpenItemRow[] | null | undefined, now: Date): OpenItemView[] {
  const out: (OpenItemView & { t: number })[] = [];
  for (const r of rows ?? []) {
    if (!r || typeof r !== "object" || r.closedAt) continue;
    const title = str(r.title), job = str(r.job), first = str(r.firstSeen);
    const t = first ? Date.parse(first) : NaN;
    if (!title || !job || Number.isNaN(t)) continue;
    const d = ageDays(first!, now);
    out.push({
      id: String(r.id ?? `${job}|${r.cardId ?? ""}|${title}`), job, jobLabel: LABEL[job] ?? job, cardId: str(r.cardId),
      title, reason: typeof r.reason === "string" ? r.reason : "", firstSeen: first!, ageDays: d, age: ageLabel(d), t,
    });
  }
  out.sort((a, b) => a.t - b.t || a.job.localeCompare(b.job) || a.title.localeCompare(b.title));
  return out.map(({ t: _t, ...v }) => v);
}

/** What one run reports: items still open, and items it resolved (closedHow required). */

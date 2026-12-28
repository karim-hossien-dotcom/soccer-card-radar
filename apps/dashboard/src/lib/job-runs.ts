/**
 * J3: shapes JobRun rows (J1) for the "Latest runs" panel on Radar home. Pure: no IO, never throws on bad jsonb.
 */
export type JobKey = "prices" | "players" | "photos";
/** Every job "JobRun"."job" accepts (JobRun_job_check, migration 20261226_jobrun_all_jobs.sql). The panel shows JobKey only. */
export const JOB_NAMES = ["prices", "players", "photos", "price-audit", "veriswap", "watchlist", "ebay-agent", "scout", "social", "digest"] as const;
export type JobName = (typeof JOB_NAMES)[number];
/** "JobRun"."status" (JobRun_status_check): running = started, not finished (openCount 0). */
export const JOB_STATUSES = ["running", "complete", "incomplete"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export type ChangeKind = "value" | "card_added" | "photo" | "estimate" | "cost";
export type JobRunRow = {
  job: string; ranAt: string; finishedAt: string | null; status: string; openCount: number;
  summary: string; reportPath: string | null; changes: unknown; photoList: unknown;
};
export type Change = { kind: ChangeKind; cardId: string; card: string; from?: unknown; to?: unknown; source?: string };
export type PhotoItem = { cardId: string; card: string; side: "front" | "back"; reason: string };
export type RunView = {
  statusLine: string; openCount: number; complete: boolean; running: boolean; stalled: boolean; summary: string; ranAt: string; finishedAt: string | null; reportPath: string | null;
  changes: Change[]; photoList: PhotoItem[]; counts: string; unreadable: number;
};
/**
 * run = the newest finished run (the running one only when nothing has finished). runningSince = ranAt of a newer run
 * still running; stalledSince = the same when it started more than STALLED_MS ago (crashed, never closed).
 */
export type JobPanel = { job: JobName; label: string; run: RunView | null; empty: string; runningSince: string | null; stalledSince: string | null };
/** A "running" row older than this is shown as stalled, not as running now. */
export const STALLED_MS = 6 * 3_600_000;

const JOBS: [JobName, string][] = [["prices", "Prices"], ["players", "Players"], ["photos", "Photos"]];
const KINDS: [ChangeKind, string, string][] = [
  ["value", "value", "values"], ["card_added", "card added", "cards added"], ["cost", "cost", "costs"],
  ["photo", "photo", "photos"], ["estimate", "estimate", "estimates"],
];
const isKind = (k: unknown): k is ChangeKind => KINDS.some(([kk]) => kk === k);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Valid items plus how many were skipped. A non-array value counts as one unreadable item. */
function parseList<T>(v: unknown, one: (o: Record<string, unknown>) => T | null): [T[], number] {
  if (v === undefined || (Array.isArray(v) && !v.length)) return [[], 0];
  if (!Array.isArray(v)) return [[], 1];
  const out: T[] = [];
  let bad = 0;
  for (const x of v) {
    const o = obj(x), item = o && one(o);
    if (item) out.push(item); else bad++;
  }
  return [out, bad];
}

function parseChange(o: Record<string, unknown>): Change | null {
  const cardId = str(o.cardId);
  if (!cardId || !isKind(o.kind)) return null;
  const c: Change = { kind: o.kind, cardId, card: str(o.card) ?? cardId };
  if ("from" in o) c.from = o.from;
  if ("to" in o) c.to = o.to;
  if (str(o.source)) c.source = o.source as string;
  return c;
}

function parsePhoto(o: Record<string, unknown>): PhotoItem | null {
  const cardId = str(o.cardId);
  if (!cardId || (o.side !== "front" && o.side !== "back")) return null;
  return { cardId, card: str(o.card) ?? cardId, side: o.side, reason: typeof o.reason === "string" ? o.reason : "" };
}

/** "12 values, 3 cards added, 2 costs, 1 photo, 4 estimates" (+ ", n unreadable"). */
export function countsLine(changes: Change[], unreadable: number): string {
  const parts = KINDS.flatMap(([k, one, many]) => {
    const n = changes.filter((c) => c.kind === k).length;
    return n ? [`${n} ${n === 1 ? one : many}`] : [];
  });
  if (unreadable) parts.push(`${unreadable} unreadable`);
  return parts.length ? parts.join(", ") : "No changes";
}

const ET = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", year: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short",
});
/** Absolute date/time in Eastern time with EDT/EST, e.g. "Sun, Nov 8, 2026, 7:43 PM EST". */
export function formatEt(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? "unknown time" : ET.format(new Date(t)).replace(/\s/g, " ");
}

/**
 * Drops the status words at the start of a summary when they repeat the status line ("Complete" / "Incomplete: N items
 * open"), with a run tag such as "(WEEKLY)", and keeps whatever follows them, on the same line or below. All of it is kept when the words disagree with
 * status/openCount, so a mismatch stays visible.
 */
export function summaryBody(summary: string, complete: boolean, open: number): string {
  const m = /^\s*(?:complete|incomplete[ \t]*:[ \t]*(\d+)(?:[ \t]+(?:open(?: items?)?|items?(?: open)?))?)(?=[ \t]*(?:[.:;,(]|\r?\n|$))/i.exec(summary);
  if (!m || (complete ? m[1] !== undefined : Number(m[1]) !== open)) return summary;
  return summary.slice(m[0].length).replace(/^[ \t]*(?:\([A-Z]+\)[ \t]*)?[.:;,]?[ \t]*/, "").replace(/^\s*\n/, "");
}

function toView(r: JobRunRow, stalled = false): RunView {
  const [changes, badC] = parseList(r.changes, parseChange);
  const [photoList, badP] = parseList(r.photoList, parsePhoto);
  const unreadable = badC + badP;
  const complete = r.status === "complete";
  const running = r.status === "running";
  const open = Number(r.openCount) || 0;
  return {
    statusLine: complete ? "Complete" : running ? (stalled ? "Stalled: started, never finished" : "Running") : `Incomplete: ${open} open`,
    openCount: open, complete, running: running && !stalled, stalled: running && stalled,
    summary: summaryBody(typeof r.summary === "string" ? r.summary : "", complete, open), ranAt: r.ranAt, finishedAt: r.finishedAt ?? null,
    reportPath: str(r.reportPath), changes, photoList, unreadable,
    // A run that has not finished and has logged nothing: say so instead of "No changes".
    counts: running && !changes.length && !unreadable ? (stalled ? "Stalled: nothing logged" : "Running: nothing logged yet") : countsLine(changes, unreadable),
  };
}

/**
 * Latest run per job (newest ranAt wins), in the order of `jobs` (default Prices, Players, Photos; O1 passes all ten). A run still "running" does not hide
 * the last finished result: the panel keeps the newest finished run and carries the running one's start in runningSince,
 * or in stalledSince when it started more than STALLED_MS before `now`.
 */
export function latestRuns(rows: JobRunRow[], now: number = Date.now(), jobs: readonly (readonly [JobName, string])[] = JOBS): JobPanel[] {
  type Best = { t: number; r: JobRunRow };
  const done = new Map<string, Best>();
  const live = new Map<string, Best>();
  for (const r of rows ?? []) {
    const t = r && typeof r.ranAt === "string" ? Date.parse(r.ranAt) : NaN;
    if (!r || Number.isNaN(t)) continue;
    const into = r.status === "running" ? live : done;
    const cur = into.get(r.job);
    if (!cur || t > cur.t) into.set(r.job, { t, r });
  }
  return jobs.map(([job, label]) => {
    const d = done.get(job);
    const l = live.get(job);
    const newerLive = l && (!d || l.t > d.t) ? l : null; // a running row older than a finished run is stale: ignored
    const stalled = !!newerLive && now - newerLive.t > STALLED_MS;
    const shown = d ?? newerLive;
    return {
      job, label, run: shown ? toView(shown.r, stalled) : null, empty: "No run logged yet",
      runningSince: d && newerLive && !stalled ? newerLive.r.ranAt : null,
      stalledSince: d && newerLive && stalled ? newerLive.r.ranAt : null,
    };
  });
}

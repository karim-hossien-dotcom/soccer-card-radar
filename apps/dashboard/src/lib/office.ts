/**
 * O1: the Office. Which job sits at which desk, what its monitor says, and when it runs next. Pure: no IO.
 * What counts as running or stalled is decided by latestRuns (job-runs.ts); this file only words it.
 */
import type { JobName, JobPanel } from "./job-runs";

/** Fixed times in Eastern time, earliest first. days: 0 = Sunday. COPY OF THE TIMETABLE in docs/WORKFLOW.md: change both together. */
type Slot = { at: readonly string[]; days?: readonly number[]; dayOfMonth?: number };
export const SCHEDULE: Record<JobName, Slot> = {
  digest: { at: ["08:17"] },
  social: { at: ["09:47"] },
  veriswap: { at: ["06:23", "08:23", "10:23", "12:23", "14:23", "16:23", "18:23", "20:23", "22:23"] },
  watchlist: { at: ["14:23"], days: [0, 2, 5] },
  "ebay-agent": { at: ["18:40"], days: [1, 4] },
  scout: { at: ["04:43"], days: [2] },
  prices: { at: ["19:43"], days: [0] },
  "price-audit": { at: ["07:13"], days: [1] },
  players: { at: ["14:53"], days: [1] },
  photos: { at: ["21:37"], dayOfMonth: 1 },
};

export const STATIONS = [
  { id: "prices", name: "Prices", jobs: [["prices", "Prices"], ["price-audit", "Price audit"]] },
  { id: "players", name: "Players and Scout", jobs: [["players", "Players"], ["scout", "Scout"]] },
  { id: "photos", name: "Photos", jobs: [["photos", "Photos"]] },
  { id: "watchlist", name: "Watchlist", jobs: [["watchlist", "Watchlist"]] },
  { id: "ebay", name: "eBay", jobs: [["ebay-agent", "eBay agent"]] },
  { id: "veriswap", name: "Veriswap", jobs: [["veriswap", "Veriswap"]] },
  { id: "social", name: "Social", jobs: [["social", "Social"]] },
  { id: "front", name: "Front desk", jobs: [["digest", "Daily digest"]] },
] as const satisfies readonly { id: string; name: string; jobs: readonly (readonly [JobName, string])[] }[];
export type StationId = (typeof STATIONS)[number]["id"];
export const OFFICE_JOBS: readonly (readonly [JobName, string])[] = STATIONS.flatMap<readonly [JobName, string]>((s) => [...s.jobs]);

export type DeskState = "running" | "stalled" | "open" | "complete" | "none";
export type Screen = {
  job: JobName; label: string; state: DeskState;
  /** The state in full ("Running since Mon, Dec 28, 12:05 PM ET") and in a word or two for a button ("Running"). */
  words: string; short: string;
  /** The last finished run. null while the first run is still going, or with no row at all. */
  last: { status: string; at: string; finishedAt: string | null; openCount: number; summary: string; reportPath: string | null } | null;
  next: string;
  /** O3: complete, and finished less than an hour ago. */
  fresh: boolean;
};
export type Station = { id: StationId; name: string; state: DeskState; short: string; screens: Screen[] };

const TZ = "America/New_York";
const SHORT = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
/** "Mon, Dec 28, 4:23 PM ET" */
export function et(t: string | number | Date): string {
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? "unknown time" : `${SHORT.format(d).replace(/\s/g, " ").replace(" at ", ", ")} ET`;
}

const PARTS = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
function wall(t: number) {
  const p = Object.fromEntries(PARTS.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
  return { y: p.year!, m: p.month!, d: p.day!, h: p.hour!, min: p.minute! };
}

/** The first scheduled start after `now`. Walks the Eastern calendar, so a clock change never shifts the wall time. */
export function nextRun(job: JobName, now: number): Date {
  const s = SCHEDULE[job];
  const today = wall(now);
  for (let i = 0; i <= 31; i++) {
    const day = new Date(Date.UTC(today.y, today.m - 1, today.d + i));
    if (s.days && !s.days.includes(day.getUTCDay())) continue;
    if (s.dayOfMonth && day.getUTCDate() !== s.dayOfMonth) continue;
    for (const at of s.at) for (const offset of [4, 5]) { // EDT, then EST: keep the one that reads as the scheduled wall time
      const [h, min] = at.split(":").map(Number) as [number, number];
      const t = day.getTime() + ((h + offset) * 60 + min) * 60_000;
      const w = wall(t);
      if (w.h === h && w.min === min && t > now) return new Date(t);
    }
  }
  throw new Error(`no next run for ${job}`); // unreachable: every slot recurs within 31 days
}

function toScreen({ job, label, run, empty, runningSince, stalledSince }: JobPanel, now: number): Screen {
  const next = et(nextRun(job, now));
  if (!run) return { job, label, state: "none", words: empty, short: "No run yet", last: null, next, fresh: false };
  const running = runningSince ?? (run.running ? run.ranAt : null);
  const stalled = stalledSince ?? (run.stalled ? run.ranAt : null);
  const last = run.running || run.stalled ? null : {
    status: run.statusLine, at: et(run.ranAt), finishedAt: run.finishedAt ? et(run.finishedAt) : null,
    openCount: run.openCount, summary: run.summary, reportPath: run.reportPath,
  };
  const base = { job, label, last, next, fresh: false };
  if (stalled) return { ...base, state: "stalled", words: `Stalled: started ${et(stalled)}, never finished`, short: "Stalled" };
  if (running) return { ...base, state: "running", words: `Running since ${et(running)}`, short: "Running" };
  if (run.complete) return { ...base, state: "complete", words: "Complete", short: "Complete", fresh: !!run.finishedAt && now - Date.parse(run.finishedAt) < 3_600_000 };
  return { ...base, state: "open", words: `${run.openCount} open`, short: `${run.openCount} open` };
}

// A desk with two jobs is announced by the one that most needs a look.
const RANK: DeskState[] = ["stalled", "running", "open", "complete", "none"];

/** `panels` = latestRuns(rows, now, OFFICE_JOBS). */
export function stations(panels: JobPanel[], now: number): Station[] {
  return STATIONS.map(({ id, name, jobs }) => {
    const screens = jobs.map(([job]) => toScreen(panels.find((p) => p.job === job)!, now));
    const lead = [...screens].sort((a, b) => RANK.indexOf(a.state) - RANK.indexOf(b.state))[0]!;
    return { id, name, state: lead.state, short: lead.short, screens };
  });
}

/** What the monitor prints under the state. The text of an earlier run is always labelled as such. */
export function screenText(s: Screen): string {
  if (!s.last) return s.state === "none" ? "" : "Nothing finished yet.";
  const text = s.last.summary.replace(/\s+/g, " ").trim() || "No summary logged.";
  return s.state === "running" || s.state === "stalled" ? `Last finished run: ${text}` : text;
}

/** Word-wraps to `max` lines of `width`; the last line ends in "..." when text is left over. */
export function clipLines(text: string, width: number, max: number, measure: (s: string) => number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let i = 0;
  while (i < words.length && lines.length < max) {
    let line = words[i++]!;
    while (i < words.length && measure(`${line} ${words[i]}`) <= width) line += ` ${words[i++]}`;
    lines.push(line);
  }
  const fit = (s: string, tail: string) => {
    let c = s;
    while (c && measure(c + tail) > width) c = c.slice(0, -1).trimEnd();
    return c + tail;
  };
  return lines.map((l, n) => (n === lines.length - 1 && i < words.length ? fit(l, "...") : measure(l) > width ? fit(l, "...") : l));
}

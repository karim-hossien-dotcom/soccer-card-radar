import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JOB_NAMES, STALLED_MS, latestRuns, type JobRunRow } from "./job-runs.ts";
import { OFFICE_JOBS, SCHEDULE, STATIONS, clipLines, et, nextRun, screenText, stations } from "./office.ts";

const NOW = Date.parse("2026-12-28T17:12:00Z"); // Mon Dec 28 2026, 12:12 PM ET
const row = (o: Partial<JobRunRow>): JobRunRow => ({
  job: "prices", ranAt: "2026-12-28T00:43:00Z", finishedAt: "2026-12-28T01:20:00Z", status: "complete", openCount: 0,
  summary: "Complete\nAll checked.", reportPath: "audits/x.md", changes: [], photoList: [], ...o,
});
const office = (rows: JobRunRow[], now = NOW) => stations(latestRuns(rows, now, OFFICE_JOBS), now);
const desk = (rows: JobRunRow[], id: string, now = NOW) => office(rows, now).find((s) => s.id === id)!;

test("eight desks; every JobRun job sits at exactly one of them", () => {
  assert.equal(STATIONS.length, 8);
  assert.deepEqual(OFFICE_JOBS.map(([j]) => j).sort(), [...JOB_NAMES].sort());
  assert.deepEqual(Object.fromEntries(STATIONS.map((s) => [s.name, s.jobs.map(([j]) => j)])), {
    Prices: ["prices", "price-audit"], "Players and Scout": ["players", "scout"], Photos: ["photos"], Watchlist: ["watchlist"],
    eBay: ["ebay-agent"], Veriswap: ["veriswap"], Social: ["social"], "Front desk": ["digest"],
  });
});

test("no row: says so, invents nothing, still knows the next run", () => {
  for (const s of office([])) for (const sc of s.screens) {
    assert.equal(sc.words, "No run logged yet");
    assert.equal(sc.last, null);
    assert.equal(screenText(sc), "");
    assert.match(sc.next, / ET$/);
  }
});

test("complete and incomplete", () => {
  const done = desk([row({ job: "veriswap" })], "veriswap");
  assert.deepEqual([done.state, done.short, done.screens[0]!.words], ["complete", "Complete", "Complete"]);
  assert.equal(done.screens[0]!.last!.at, "Sun, Dec 27, 7:43 PM ET");
  assert.equal(screenText(done.screens[0]!), "All checked.");
  const open = desk([row({ job: "ebay-agent", status: "incomplete", openCount: 3, summary: "Incomplete: 3 items open\n- a" })], "ebay");
  assert.deepEqual([open.state, open.short, open.screens[0]!.words, open.screens[0]!.last!.openCount], ["open", "3 open", "3 open", 3]);
});

test("O3: fresh = complete and finished within the hour, by its finish time", () => {
  const fresh = (o: Partial<JobRunRow>) => desk([row({ job: "veriswap", ...o })], "veriswap").screens[0]!.fresh;
  assert.equal(fresh({ finishedAt: new Date(NOW - 59 * 60_000).toISOString() }), true);
  assert.equal(fresh({ finishedAt: new Date(NOW - 60 * 60_000).toISOString() }), false);
  assert.equal(fresh({ ranAt: new Date(NOW - 60_000).toISOString(), finishedAt: null }), false);
  assert.equal(fresh({ status: "incomplete", openCount: 1, finishedAt: new Date(NOW - 60_000).toISOString() }), false);
});

test("running over an earlier result: running since its start, the earlier text labelled as earlier", () => {
  const s = desk([row({}), row({ status: "running", ranAt: "2026-12-28T17:00:00Z", finishedAt: null, summary: "" })], "prices").screens[0]!;
  assert.equal(s.state, "running");
  assert.equal(s.words, "Running since Mon, Dec 28, 12:00 PM ET");
  assert.equal(screenText(s), "Last finished run: All checked.");
});

test("a first run still going has no last run", () => {
  const s = desk([row({ status: "running", ranAt: "2026-12-28T17:00:00Z", finishedAt: null, summary: "" })], "prices").screens[0]!;
  assert.deepEqual([s.state, s.last, screenText(s)], ["running", null, "Nothing finished yet."]);
});

test("stalled follows job-runs.ts: the same limit, with or without an earlier result", () => {
  const start = NOW - STALLED_MS - 60_000;
  const live = row({ job: "photos", status: "running", ranAt: new Date(start).toISOString(), finishedAt: null, summary: "" });
  for (const rows of [[live], [live, row({ job: "photos", ranAt: "2026-12-02T02:37:00Z" })]]) {
    const s = desk(rows, "photos");
    assert.equal(s.state, "stalled");
    assert.equal(s.screens[0]!.words, `Stalled: started ${et(start)}, never finished`);
  }
  assert.equal(desk([live], "photos", start + STALLED_MS - 1).state, "running");
});

test("a desk with two jobs is announced by the one that most needs a look", () => {
  const running = row({ job: "scout", status: "running", ranAt: "2026-12-28T17:00:00Z" });
  const open = row({ job: "players", status: "incomplete", openCount: 2 });
  assert.equal(desk([running, open], "players").short, "Running");
  assert.equal(desk([open, row({ job: "scout" })], "players").short, "2 open");
  assert.equal(desk([row({ job: "scout" })], "players").short, "Complete");
});

const next = (job: Parameters<typeof nextRun>[0], from: string) => nextRun(job, Date.parse(from)).toISOString();

test("next run: daily, by weekday, monthly", () => {
  // Veriswap, every two hours from 6:23 AM to 10:23 PM EST, then tomorrow's first
  assert.equal(next("veriswap", "2026-12-28T10:00:00Z"), "2026-12-28T11:23:00.000Z");
  assert.equal(next("veriswap", "2026-12-28T17:12:00Z"), "2026-12-28T17:23:00.000Z");
  assert.equal(next("veriswap", "2026-12-28T17:23:00Z"), "2026-12-28T19:23:00.000Z");
  assert.equal(next("veriswap", "2026-12-29T01:24:00Z"), "2026-12-29T03:23:00.000Z");
  assert.equal(next("veriswap", "2026-12-29T03:24:00Z"), "2026-12-29T11:23:00.000Z");
  assert.equal(next("digest", "2026-12-28T17:12:00Z"), "2026-12-29T13:17:00.000Z"); // tomorrow
  assert.equal(next("digest", "2026-12-28T13:17:00Z"), "2026-12-29T13:17:00.000Z"); // at the start itself: the one after
  assert.equal(next("watchlist", "2026-12-28T17:12:00Z"), "2026-12-29T19:23:00.000Z"); // Tue
  assert.equal(next("ebay-agent", "2026-12-28T23:41:00Z"), "2026-12-31T23:40:00.000Z"); // Mon passed: Thu
  assert.equal(next("prices", "2026-12-28T00:44:00Z"), "2027-01-04T00:43:00.000Z"); // Sun passed: next Sun, over the new year
  assert.equal(next("photos", "2026-12-28T17:12:00Z"), "2027-01-02T02:37:00.000Z"); // the 1st, 9:37 PM
  assert.equal(next("photos", "2027-01-02T02:38:00Z"), "2027-02-02T02:37:00.000Z"); // a full 31 days on
});

test("next run keeps its Eastern wall time across both clock changes", () => {
  assert.equal(next("prices", "2027-03-14T04:00:00Z"), "2027-03-14T23:43:00.000Z"); // Mar 14: the day EDT starts, 7:43 PM = -4
  assert.equal(next("digest", "2027-03-13T14:00:00Z"), "2027-03-14T12:17:00.000Z"); // 8:17 AM EDT
  assert.equal(next("digest", "2026-10-31T13:00:00Z"), "2026-11-01T13:17:00.000Z"); // Nov 1: the day EST returns
  // 11:30 PM ET is already tomorrow in UTC: the day is counted in Eastern time.
  assert.equal(next("scout", "2026-12-29T04:30:00Z"), "2026-12-29T09:43:00.000Z");
});

test("the timetable matches the table in docs/WORKFLOW.md", () => {
  const doc = readFileSync(new URL("../../../../docs/WORKFLOW.md", import.meta.url), "utf8");
  const ROW: Record<string, string> = { digest: "One card digest", social: "Social media manager", veriswap: "Veriswap", watchlist: "Watchlist targets", "ebay-agent": "eBay agent", scout: "Scout:", prices: "Prices:", "price-audit": "Independent price audit", players: "Players:", photos: "Photos" };
  const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  for (const [job, s] of Object.entries(SCHEDULE)) {
    const times = s.at.map((at) => {
      const [h, m] = at.split(":").map(Number) as [number, number];
      return `${h % 12 || 12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
    });
    assert.deepEqual([...s.at].sort(), s.at, `${job}: times out of order`);
    const when = `${s.dayOfMonth ? "1st of month" : s.days ? s.days.map((d) => NAMES[d]).join(", ") : "Daily"} ${times.join(", ")}`;
    assert.ok(doc.includes(`| ${when} | ${ROW[job]}`), `${job}: "${when}" is not on its row`);
  }
});

test("clipped text ends in ... only when something is left out; a long word cannot overflow", () => {
  const len = (s: string) => s.length;
  assert.deepEqual(clipLines("one two three", 7, 2, len), ["one two", "three"]);
  assert.deepEqual(clipLines("one two three four five", 9, 2, len), ["one two", "three..."]);
  assert.deepEqual(clipLines("abcdefghijkl", 6, 2, len), ["abc..."]);
  assert.deepEqual(clipLines("", 6, 2, len), []);
});

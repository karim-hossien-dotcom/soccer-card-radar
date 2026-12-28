import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { latestRuns, formatEt, countsLine, summaryBody, JOB_NAMES, JOB_STATUSES, STALLED_MS, type JobRunRow } from "./job-runs.ts";

const row = (o: Partial<JobRunRow>): JobRunRow => ({
  job: "prices", ranAt: "2026-11-09T00:43:00Z", finishedAt: null, status: "complete", openCount: 0,
  summary: "Complete", reportPath: null, changes: [], photoList: [], ...o,
});

test("one entry per job in fixed order; job with no row -> No run logged yet", () => {
  const out = latestRuns([row({ job: "photos" }), row({ job: "prices" })]);
  assert.deepEqual(out.map((p) => p.label), ["Prices", "Players", "Photos"]);
  assert.equal(out[1]!.run, null);
  assert.equal(out[1]!.empty, "No run logged yet");
  assert.ok(out[0]!.run && out[2]!.run);
});

test("newest ranAt wins regardless of input order; unknown jobs ignored", () => {
  const out = latestRuns([
    row({ summary: "old", ranAt: "2026-11-02T00:43:00Z" }),
    row({ summary: "new", ranAt: "2026-11-09T00:43:00Z" }),
    row({ summary: "older", ranAt: "2026-10-26T00:43:00Z" }),
    row({ job: "foo", summary: "nope", ranAt: "2026-12-01T00:00:00Z" }),
  ]);
  assert.equal(out[0]!.run!.summary, "new");
  assert.equal(out.length, 3);
});

test("status line", () => {
  const [p, pl] = latestRuns([row({}), row({ job: "players", status: "incomplete", openCount: 2 })]);
  assert.equal(p!.run!.statusLine, "Complete");
  assert.equal(pl!.run!.statusLine, "Incomplete: 2 open");
});

test("summary's first line is dropped when it repeats the status line, kept when it disagrees", () => {
  const [p, pl] = latestRuns([
    row({ summary: "Complete\n41 cards checked." }),
    row({ job: "players", status: "incomplete", openCount: 2, summary: "Incomplete: 2 items open\n- a\n- b" }),
  ]);
  assert.equal(p!.run!.summary, "41 cards checked.");
  assert.equal(pl!.run!.summary, "- a\n- b");
  assert.equal(latestRuns([row({ summary: "Complete" })])[0]!.run!.summary, "");
  assert.equal(summaryBody("Incomplete: 3 items open\n- a", false, 2), "Incomplete: 3 items open\n- a");
  assert.equal(summaryBody("Incomplete: 1 open\n- a", true, 0), "Incomplete: 1 open\n- a");
  assert.equal(summaryBody("Completed 41 checks", true, 0), "Completed 41 checks");
});

test("a one-line summary loses only the repeated status words", () => {
  assert.equal(summaryBody("Incomplete: 32 items open (WEEKLY). 94 values verified and applied, 3 kept.", false, 32), "94 values verified and applied, 3 kept.");
  assert.equal(summaryBody("Incomplete: 3 open (Highlights not created). Ranked", false, 3), "(Highlights not created). Ranked");
  assert.equal(summaryBody("Complete (5 hours late: fired 8:17 AM). No new replies", true, 0), "(5 hours late: fired 8:17 AM). No new replies");
  assert.equal(summaryBody("Complete. Digest: 5 replies picked up", true, 0), "Digest: 5 replies picked up");
  assert.equal(summaryBody("Incomplete: 1 item open. One photo missing", false, 1), "One photo missing");
  assert.equal(summaryBody("Incomplete: 2 open\r\n\n- a\n- b", false, 2), "- a\n- b");
  // Another count, another status or a longer sentence: nothing is cut.
  for (const [s, complete, open] of [["Incomplete: 32 items open (WEEKLY). 94 values", false, 3], ["Complete. All good", false, 2], ["Incomplete: 2 blocked by a login", false, 2], ["Complete with notes", true, 0]] as const) assert.equal(summaryBody(s, complete, open), s);
});

test("counts per kind from changes, plus photoList length", () => {
  const ch = (kind: string, i: number) => ({ kind, cardId: `c${i}`, card: `Card ${i}` });
  const changes = [
    ...Array.from({ length: 12 }, (_, i) => ch("value", i)),
    ...Array.from({ length: 3 }, (_, i) => ch("card_added", i)),
    ...Array.from({ length: 2 }, (_, i) => ch("cost", i)),
    ch("photo", 1),
    ...Array.from({ length: 4 }, (_, i) => ch("estimate", i)),
  ];
  const r = latestRuns([row({ changes, photoList: [{ cardId: "c1", card: "Card 1", side: "back", reason: "no scan" }] })])[0]!.run!;
  assert.equal(r.counts, "12 values, 3 cards added, 2 costs, 1 photo, 4 estimates");
  assert.equal(r.photoList.length, 1);
  assert.equal(r.changes.length, 22);
  assert.equal(countsLine([], 0), "No changes");
});

test("value/cost rows keep from/to/source", () => {
  const r = latestRuns([row({ changes: [{ kind: "value", cardId: "a", card: "A", from: 100, to: 120.5, source: "ebay_sold" }] })])[0]!.run!;
  assert.deepEqual(r.changes[0], { kind: "value", cardId: "a", card: "A", from: 100, to: 120.5, source: "ebay_sold" });
});

test("malformed jsonb: items skipped and counted as unreadable, never throws", () => {
  assert.doesNotThrow(() => latestRuns([row({ changes: "oops" as unknown, photoList: { a: 1 } as unknown })]));
  const a = latestRuns([row({ changes: "oops" as unknown, photoList: null as unknown })])[0]!.run!;
  assert.equal(a.changes.length, 0);
  assert.equal(a.unreadable, 2);
  assert.match(a.counts, /2 unreadable/);
  const b = latestRuns([row({
    changes: [{ kind: "value", card: "no id" }, null, 7, { kind: "bogus", cardId: "x", card: "X" }, { kind: "cost", cardId: "ok", card: "OK", from: 1, to: 2 }],
    photoList: [{ card: "no id", side: "front", reason: "r" }, { cardId: "p", card: "P", side: "top", reason: "r" }, { cardId: "q", card: "Q", side: "front", reason: "no scan" }],
  })])[0]!.run!;
  assert.equal(b.changes.length, 1);
  assert.equal(b.photoList.length, 1);
  assert.equal(b.unreadable, 6);
  assert.equal(b.counts, "1 cost, 6 unreadable");
  // whole row malformed: bad ranAt / missing fields
  assert.doesNotThrow(() => latestRuns([{ job: "prices" } as unknown as JobRunRow, null as unknown as JobRunRow]));
});

test("ET formatting at the DST edge (2026-11-01: 1:30 AM happens twice)", () => {
  assert.equal(formatEt("2026-11-01T05:30:00Z"), "Sun, Nov 1, 2026, 1:30 AM EDT");
  assert.equal(formatEt("2026-11-01T06:30:00Z"), "Sun, Nov 1, 2026, 1:30 AM EST");
  assert.equal(formatEt("2026-11-09T00:43:00Z"), "Sun, Nov 8, 2026, 7:43 PM EST");
  assert.equal(formatEt("not a date"), "unknown time");
  assert.equal(formatEt(null), "unknown time");
});

test("J1: a running row shows as Running, and never hides the last finished run", () => {
  const NOW = Date.parse("2026-12-27T01:00:00Z");
  const latest = (rows: JobRunRow[]) => latestRuns(rows, NOW);
  const only = latest([row({ status: "running", summary: "", ranAt: "2026-12-27T00:43:00Z" })])[0]!;
  assert.equal(only.run!.counts, "Running: nothing logged yet");
  assert.equal(only.stalledSince, null);
  assert.equal(only.run!.statusLine, "Running");
  assert.equal(only.run!.running, true);
  assert.equal(only.run!.complete, false);
  assert.equal(only.runningSince, null);
  // The same row twice (page.tsx asks for "newest finished" and "newest of any status") changes nothing.
  const both = latest([
    row({ summary: "Complete\n41 cards checked.", ranAt: "2026-12-20T00:43:00Z" }),
    row({ status: "running", summary: "", ranAt: "2026-12-27T00:43:00Z" }),
    row({ summary: "Complete\n41 cards checked.", ranAt: "2026-12-20T00:43:00Z" }),
  ])[0]!;
  assert.equal(both.run!.statusLine, "Complete");
  assert.equal(both.run!.running, false);
  assert.equal(both.run!.summary, "41 cards checked.");
  assert.equal(both.runningSince, "2026-12-27T00:43:00Z");
  // A running row older than a finished run was never closed: ignored.
  const stale = latest([row({ status: "running", ranAt: "2026-12-13T00:43:00Z" }), row({ ranAt: "2026-12-20T00:43:00Z" })])[0]!;
  assert.equal(stale.run!.statusLine, "Complete");
  assert.equal(stale.runningSince, null);
  assert.equal(latestRuns([row({})])[0]!.runningSince, null);
});

test("J1: a running row older than 6 hours is stalled, and the last finished run is still shown", () => {
  const start = "2026-12-27T00:43:00Z";
  const rows = [row({ summary: "Complete\n41 cards checked.", ranAt: "2026-12-20T00:43:00Z" }), row({ status: "running", summary: "", ranAt: start })];
  const at = (ms: number) => latestRuns(rows, Date.parse(start) + ms)[0]!;
  const fresh = at(STALLED_MS);
  assert.equal(fresh.runningSince, start);
  assert.equal(fresh.stalledSince, null);
  const old = at(STALLED_MS + 1);
  assert.equal(old.runningSince, null);
  assert.equal(old.stalledSince, start);
  assert.equal(old.run!.statusLine, "Complete");
  assert.equal(old.run!.summary, "41 cards checked.");
  assert.equal(old.run!.stalled, false);
  // Nothing finished yet: the stalled run itself is shown, as stalled, never as "Running" or "No changes".
  const alone = latestRuns([rows[1]!], Date.parse(start) + STALLED_MS + 1)[0]!;
  assert.equal(alone.run!.statusLine, "Stalled: started, never finished");
  assert.equal(alone.run!.running, false);
  assert.equal(alone.run!.stalled, true);
  assert.equal(alone.run!.counts, "Stalled: nothing logged");
  assert.equal(alone.stalledSince, null);
  assert.equal(STALLED_MS, 6 * 3_600_000);
  // A running row that already logged changes shows its counts.
  const some = latestRuns([row({ status: "running", ranAt: start, changes: [{ kind: "value", cardId: "c1", card: "Card 1" }] })], Date.parse(start) + 1000)[0]!;
  assert.equal(some.run!.counts, "1 value");
});

test("J1: JOB_NAMES and JOB_STATUSES are exactly what migration 20261226_jobrun_all_jobs.sql allows", () => {
  const sql = readFileSync(new URL("../../../../packages/db/migrations/20261226_jobrun_all_jobs.sql", import.meta.url), "utf8")
    .split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
  const list = (name: string) => {
    const m = new RegExp(`add constraint "${name}"\\s+check \\([^;]*?array\\[([^\\]]*)\\]`, "i").exec(sql);
    assert.ok(m, `${name} not found`);
    return [...m![1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]).sort();
  };
  assert.deepEqual(list("JobRun_job_check"), [...JOB_NAMES].sort());
  assert.deepEqual(list("JobRun_status_check"), [...JOB_STATUSES].sort());
  for (const keep of ["prices", "players", "photos", "price-audit", "veriswap"]) assert.ok((JOB_NAMES as readonly string[]).includes(keep), keep);
  assert.match(sql, /drop constraint if exists "JobRun_job_check"/);
  assert.match(sql, /drop constraint if exists "JobRun_status_check"/);
  assert.doesNotMatch(sql, /\b(insert|update|delete|truncate|drop table)\b/i);
  assert.match(sql, /raise exception[\s\S]*\ncommit;/i); // post-assert inside the transaction
});

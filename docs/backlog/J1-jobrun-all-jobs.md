# J1 (Dec 26 2026): JobRun accepts every scheduled job and a "running" status

Id: J1-jobrun-all-jobs (the Nov 3 J1 is the table itself, docs/backlog/job-results.md). Status: in progress (build approved
by Karim, "Go for everything", Dec 26 2026 1:33 AM ET, relayed by the coordinator). Migration file written, NOT applied:
applying it is a schema change and needs Karim's yes. Size: S. Risk: low (two check constraints widened; no data change).
Branch: fix/G1-guard-and-jobrun.

Why: "JobRun" allows job in (prices, players, photos, price-audit, veriswap) and status in (complete, incomplete). The
watchlist, eBay agent, Scout, social and digest jobs cannot log a run, and no job can log its start.

Scope:
- packages/db/migrations/20261226_jobrun_all_jobs.sql: replaces "JobRun_job_check" and "JobRun_status_check".
  "JobRun_status_open_check" is unchanged, so a running row has openCount 0.
- apps/dashboard/src/lib/job-runs.ts: JOB_NAMES / JobName, JOB_STATUSES / JobStatus; a running row reads "Running";
  latestRuns keeps the newest finished run per job and reports a newer running one in `runningSince`.
- apps/dashboard/src/app/page.tsx: per job, newest finished run + newest run of any status (6 small queries, was 3).
- apps/dashboard/src/app/latest-runs.tsx: one muted line "Running now, started ..."; no new panel, page or control.
- packages/db/src/database.types.ts: comment only (job and status stay `string`).

## Acceptance criteria
1. After the migration, an insert with each of the 10 job names and status running / complete / incomplete passes; job
   'foo' and status 'done' fail; running with openCount > 0 fails. (packages/db/test/jobrun_all_jobs.check.sh, throwaway
   Postgres only. Run Dec 26 2026 on a local Postgres 16, removed afterwards: 46/46 ok; job_run.check.sh still passes.)
   The migration ends with a post-assert inside its transaction: it raises, and everything rolls back, unless
   JobRun_job_check and JobRun_status_check hold exactly the intended values, JobRun_status_open_check exists and no
   other check on job or status is left (a hand-made check under another name). The check script proves the refusal.
2. Running it twice gives the same constraints (drop if exists + add, in one transaction).
3. The TypeScript lists equal the migration's lists (unit test reads the SQL file).
4. Radar home: a running row never replaces the last finished result; with no finished run it shows "Running" in muted
   text, not "Incomplete: 0 open" in red, and "Running: nothing logged yet" instead of "No changes". A running row
   older than the newest finished run is ignored.
5. A running row that started more than 6 hours ago (STALLED_MS) is shown as stalled, never as "Running now"; the last
   finished run is still shown.

## Open points for the coordinator
- The repo has no migration that added 'veriswap' to the job check (it was changed in Supabase directly), so the live
  constraint names were not verified from here. The file's header has the one-line query to confirm them before applying.
- "OpenItem".job has its own check (prices, players, photos, price-audit; 20261112e_open_item.sql). Not widened: the new
  jobs can log runs but not open items. Separate ticket if wanted.
- Radar home still shows three panels (Prices, Players, Photos). Showing the other jobs is new UI: not in this ticket.
- UAT not done (no Playwright install on this machine); the only visible change needs a running row to appear.

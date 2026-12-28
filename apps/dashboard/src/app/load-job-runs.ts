import { supabase } from "@soccer-card-radar/db";
import { fixtureMode } from "./collection/load";
import type { JobName, JobRunRow } from "@/lib/job-runs";

const COLS = 'job, "ranAt", "finishedAt", status, "openCount", summary, "reportPath", changes, "photoList"';
/** Without the change and photo lists: the Office does not show them and asks once a minute. */
export const COLS_LIGHT = 'job, "ranAt", "finishedAt", status, "openCount", summary, "reportPath"';

/** The JobRun rows `latestRuns` needs (Radar home and the Office). */
export async function loadJobRuns(jobs: readonly JobName[], cols: string = COLS): Promise<JobRunRow[]> {
  if (fixtureMode()) {
    const { readFile } = await import("node:fs/promises");
    return (JSON.parse(await readFile(process.env.COLLECTION_FIXTURE!, "utf8")).jobRuns ?? []) as JobRunRow[];
  }
  // J1 (Dec 26 2026): per job, the newest finished run and the newest run of any status (it may still be "running").
  const res = await Promise.all([
    ...jobs.map((job) => supabase.from("JobRun").select(cols).eq("job", job).neq("status", "running").order("ranAt", { ascending: false }).limit(1)),
    ...jobs.map((job) => supabase.from("JobRun").select(cols).eq("job", job).order("ranAt", { ascending: false }).limit(1)),
  ]);
  for (const r of res) if (r.error) throw new Error(r.error.message);
  return res.flatMap((r) => (r.data ?? []) as unknown as JobRunRow[]);
}

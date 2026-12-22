import { supabase } from "@soccer-card-radar/db";
import { buildWatch, type WatchView } from "@/lib/watch";

/** W1: the Snipe tab reads the newest run of "WatchTarget" (written by the every-3-days watchlist job). Read only. */
const fixtureMode = () => !!process.env.WATCH_FIXTURE && process.env.NODE_ENV !== "production";

async function fetchRows(): Promise<unknown[]> {
  // Local UAT without database access: WATCH_FIXTURE=path/to/watch.json (ignored in production).
  if (fixtureMode()) {
    const { readFile } = await import("node:fs/promises");
    const data = JSON.parse(await readFile(process.env.WATCH_FIXTURE!, "utf8")) as unknown;
    return Array.isArray(data) ? data : ((data as { rows?: unknown[] } | null)?.rows ?? []);
  }
  const newest = await supabase.from("WatchTarget").select('"runAt"').order("runAt", { ascending: false }).limit(1);
  if (newest.error) throw new Error(newest.error.message);
  const runAt = newest.data?.[0]?.runAt;
  if (!runAt) return [];
  const rows = await supabase.from("WatchTarget").select("*").eq("runAt", runAt);
  if (rows.error) throw new Error(rows.error.message);
  return rows.data ?? [];
}

export async function loadWatch(): Promise<WatchView> {
  return buildWatch(await fetchRows());
}

import { readFile } from "node:fs/promises";
import shipped from "@/data/matchday.json";
import { loadMatchday, type Matchday } from "@/lib/matchday";

/** R2: kit numbers, clubs and fixtures from the one static file src/data/matchday.json (the coordinator replaces it;
 * no database, no API). Local UAT: MATCHDAY_FIXTURE=path/to/matchday.json (ignored in production). A file that cannot
 * be read loads as empty, so the pages only lose their matchday blocks. */
export async function readMatchday(): Promise<Matchday> {
  const f = process.env.MATCHDAY_FIXTURE;
  if (f && process.env.NODE_ENV !== "production") {
    try { return loadMatchday(JSON.parse(await readFile(f, "utf8"))); } catch { return loadMatchday(null); }
  }
  return loadMatchday(shipped);
}

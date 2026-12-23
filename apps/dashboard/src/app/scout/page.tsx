import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import shipped from "@/data/scout.json";
import { loadScout, fmtDay } from "@/lib/scout";
import ScoutView from "./scout-view";
import { uatDelay } from "@/lib/uat-delay";

export const metadata: Metadata = { title: "Scout" };

/** SC1/SC2: rookie travel map. Data is the one static file src/data/scout.json (the coordinator replaces it); no
 * database, no API. The only price is the file's sourced market.gold50 (SC2); the app computes none. The login lock is src/middleware.ts, which covers every path not on its OPEN list. */
/** Local UAT with more data than the shipped file: SCOUT_FIXTURE=path/to/scout.json (ignored in production).
 * SCOUT_GLOBE=1 (also ignored in production) keeps the SVG globe so the SC1/SC2 UAT scripts run as written (R6). */
async function rawScout(): Promise<unknown> {
  const f = process.env.SCOUT_FIXTURE;
  if (f && process.env.NODE_ENV !== "production") return JSON.parse(await readFile(f, "utf8"));
  return shipped;
}

export default async function ScoutPage() {
  await uatDelay(); // UAT only; no wait in production
  const data = loadScout(await rawScout());
  return (
    <>
      <header className="page-head">
        <h1>Scout</h1>
        <p>Rookies and second- and third-year players from the card checklists, by league and club. Pick a league, a player or a marker to fly to the club&apos;s city and stadium.</p>
        {data.updated && <p className="muted" style={{ fontSize: "var(--t-sm)" }}>Data updated {fmtDay(data.updated)}</p>}
      </header>
      {data.leagues.length === 0
        ? <p className="notice">No players in the scout file yet.</p>
        : <ScoutView data={data} mapOff={process.env.NODE_ENV !== "production" && process.env.SCOUT_GLOBE === "1"} />}
    </>
  );
}

import type { Metadata } from "next";
import raw from "@/data/scout.json";
import { loadScout, clubMarkers, fmtDay } from "@/lib/scout";
import ScoutView from "./scout-view";

export const metadata: Metadata = { title: "Scout · Card Radar" };

/** SC1: rookie travel map. Data is the one static file src/data/scout.json (the coordinator replaces it); no database,
 * no API, no prices. The login lock is src/middleware.ts, which covers every path not on its OPEN list. */
export default function ScoutPage() {
  const data = loadScout(raw);
  const markers = clubMarkers(data);
  return (
    <>
      <header className="page-head">
        <h1>Scout</h1>
        <p>Rookies from the card checklists, by league and club. Pick a league, a rookie or a marker to fly to the club&apos;s city.</p>
        {data.updated && <p className="muted" style={{ fontSize: "var(--t-sm)" }}>Data updated {fmtDay(data.updated)}</p>}
      </header>
      {data.leagues.length === 0
        ? <p className="notice">No rookies in the scout file yet.</p>
        : <ScoutView data={data} markers={markers} />}
    </>
  );
}

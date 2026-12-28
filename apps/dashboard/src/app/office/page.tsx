import type { Metadata } from "next";
import { latestRuns } from "@/lib/job-runs";
import { OFFICE_JOBS, et, stations, type Station } from "@/lib/office";
import { COLS_LIGHT, loadJobRuns } from "../load-job-runs";
import OfficeView from "./office-view";

// O1: every scheduled job at its desk (read-only). Times are worded on the server, so nothing can mismatch on hydration.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Office" };

export default async function OfficePage() {
  const now = Date.now();
  let list: Station[] | null = null, error: string | null = null;
  try {
    list = stations(latestRuns(await loadJobRuns(OFFICE_JOBS.map(([job]) => job), COLS_LIGHT), now, OFFICE_JOBS), now);
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <>
      <header className="page-head">
        <h1>The Office</h1>
        <p>Every job at its desk. The screens show the latest logged run of each one.</p>
      </header>
      <OfficeView list={list} error={error} asOf={et(now)} />
    </>
  );
}

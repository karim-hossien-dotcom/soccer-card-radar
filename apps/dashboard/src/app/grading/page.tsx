import { loadGrading } from "./load";
import GradingView from "./grading-view";
import { uatDelay } from "@/lib/uat-delay";

export const metadata = { title: "Grading room" };

export const dynamic = "force-dynamic";

export default async function GradingPage() {
  try {
    await uatDelay(); // UAT only; no wait in production
    return <GradingView {...await loadGrading()} />;
  } catch (e) {
    return <p className="notice">Couldn&apos;t load grading: {(e as Error).message}</p>;
  }
}

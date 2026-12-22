import { loadCollection } from "../load";
import CollectionView from "../collection-view";
import { readMatchday } from "../matchday-load";
import { uatDelay } from "@/lib/uat-delay";

export const metadata = { title: "Squad" };

export const dynamic = "force-dynamic";

export default async function CollectionPage({ searchParams }: { searchParams?: { card?: string | string[] } }) {
  const card = typeof searchParams?.card === "string" ? searchParams.card : undefined; // J2: /collection?card=<id> opens that drawer
  try {
    await uatDelay(); // UAT only; no wait in production
    const [data, matchday] = await Promise.all([loadCollection(), readMatchday()]);
    return <CollectionView {...data} matchday={matchday} openId={card} />;
  } catch (e) {
    return (
      <div className="notice">
        Couldn&apos;t load the collection: {(e as Error).message}
      </div>
    );
  }
}

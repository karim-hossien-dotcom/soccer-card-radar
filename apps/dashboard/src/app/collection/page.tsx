import { loadCollection } from "./load";
import { fetchBulk } from "./bulk-load";
import CollectionView from "./collection-view";

export const dynamic = "force-dynamic";

export default async function CollectionPage({ searchParams }: { searchParams?: { card?: string | string[] } }) {
  const card = typeof searchParams?.card === "string" ? searchParams.card : undefined; // J2: /collection?card=<id> opens that drawer
  try {
    // R4: Bulk is read beside the Vault, never merged into it; a Bulk read error leaves the Vault working.
    const [data, bulk] = await Promise.all([
      loadCollection(),
      fetchBulk().catch((e: Error) => { console.error("bulk load failed:", e.message); return null; }),
    ]);
    return <CollectionView {...data} bulk={bulk} openId={card} />;
  } catch (e) {
    return (
      <div style={{ padding: 16, border: "1px solid var(--border)", borderRadius: 10, color: "var(--text-2)" }}>
        Couldn&apos;t load the collection: {(e as Error).message}
      </div>
    );
  }
}

/**
 * G1: Grading tab. Pure grouping over Vault cards; IO lives in app/grading/load.ts.
 */
export type GCard = {
  id: string; status: string; item: string; player: string; gradeLabel: string; submissionId: string | null;
  cost: number | null; valueNow: number | null; psa10: number | null; psa9: number | null;
  net10: number | null; net9: number | null; decision: string | null;
};
export type Submission = {
  id: string; subNumber: string | null; grader: string; serviceLevel: string | null; feePerCard: number | null;
  status: string | null; arrivedOn: string | null; estComplete: string | null;
};
export type OpenSub = Submission & { cards: GCard[]; cost: number | null; if9: number; if10: number; priced9: number; priced10: number };
export type BackCard = GCard & { gain: number | null; cracked: boolean };
export type Grading = {
  open: OpenSub[];
  back: BackCard[];
  backTotals: { cards: number; cost: number; value: number; gain: number; grades: [string, number][] };
  candidates: GCard[];
};

const DONE = /complet(ed)?$/i; // "Completed" is done; "Completing" is still at PSA
/** Adds the known numbers; the page says how many of the cards are priced. */
const sum = (xs: (number | null)[]) => Math.round(xs.reduce<number>((s, x) => (x === null ? s : s + x), 0) * 100) / 100;

export function buildGrading(cards: GCard[], subs: Submission[]): Grading {
  const atPsa = cards.filter((c) => c.status === "at_grader" && c.submissionId);
  const open = subs
    .filter((s) => !DONE.test(s.status ?? "") || atPsa.some((c) => c.submissionId === s.id))
    .map((s) => {
      const list = atPsa.filter((c) => c.submissionId === s.id);
      return { ...s, cards: list, cost: list.some((c) => c.cost === null) ? null : sum(list.map((c) => c.cost)), if9: sum(list.map((c) => c.psa9)), if10: sum(list.map((c) => c.psa10)), priced9: list.filter((c) => c.psa9 !== null).length, priced10: list.filter((c) => c.psa10 !== null).length };
    })
    // An order with nothing left at PSA is done once any of its cards is back, whatever its status says.
    .filter((s) => s.cards.length > 0 || (!DONE.test(s.status ?? "") && !cards.some((c) => c.submissionId === s.id)))
    .sort((a, b) => (a.arrivedOn ?? "9").localeCompare(b.arrivedOn ?? "9"));

  const back = cards
    .filter((c) => c.submissionId && (c.status === "graded" || c.status === "raw"))
    .map((c) => ({ ...c, cracked: c.status === "raw", gain: c.valueNow !== null && c.cost !== null ? Math.round((c.valueNow - c.cost) * 100) / 100 : null }))
    .sort((a, b) => (a.submissionId ?? "").localeCompare(b.submissionId ?? "") || (b.valueNow ?? -1) - (a.valueNow ?? -1));
  const counts = new Map<string, number>();
  for (const c of back) { const g = c.cracked ? "Cracked" : c.gradeLabel; counts.set(g, (counts.get(g) ?? 0) + 1); }
  const withBoth = back.filter((c) => c.gain !== null);

  const candidates = cards
    .filter((c) => c.status === "raw" && !c.submissionId && c.decision?.startsWith("Grade"))
    .sort((a, b) => (b.net9 ?? -1e9) - (a.net9 ?? -1e9));

  return {
    open,
    back,
    backTotals: {
      cards: back.length,
      cost: sum(withBoth.map((c) => c.cost)),
      value: sum(withBoth.map((c) => c.valueNow)),
      gain: sum(withBoth.map((c) => c.gain)),
      grades: [...counts.entries()].sort((a, b) => (parseFloat(b[0].split(" ").pop() ?? "") || -1) - (parseFloat(a[0].split(" ").pop() ?? "") || -1)),
    },
    candidates,
  };
}

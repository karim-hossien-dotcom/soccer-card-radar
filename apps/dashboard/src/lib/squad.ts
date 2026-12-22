/** R2 squad sheet, card detail and share card: the pure text helpers. Everything shown comes from the card's own row,
 * its newest CardPop row or the matchday file; a field that is not there gives null and the page leaves the cell or
 * block out. Nothing is guessed. No dependencies, so node --test runs it directly. */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDay = (d: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${MONTHS[+d.slice(5, 7) - 1] ?? d.slice(5, 7)} ${+d.slice(8, 10)}, ${d.slice(0, 4)}` : d);

/**
 * The serial chip: a serial written in the card line ("19/49") comes first, then a print run written there ("/50"),
 * then Card.printRun ("/50"); none of them = null. In the card line only a stand-alone token counts. Left out on
 * purpose: a card number ("#24/25"), a season ("2024/25", or "24/25" when the line names the 2024-25 season) and
 * anything where the copy number is above the print run.
 */
export function serialOf(item: string | null | undefined, printRun?: number | null): string | null {
  const seasons = new Set<string>();
  for (const m of (item ?? "").matchAll(/(?<!\d)(?:19|20)(\d{2})[-/](?:(?:19|20)?(\d{2}))(?!\d)/g)) seasons.add(`${m[1]}/${m[2]}`);
  let run: string | null = null;
  for (const tok of (item ?? "").trim().split(/\s+/)) {
    const full = /^(\d{1,3})\/(\d{1,5})$/.exec(tok);
    if (full) {
      const n = Number(full[1]), d = Number(full[2]);
      if (n >= 1 && n <= d && !seasons.has(`${full[1]}/${full[2]}`)) return `${n}/${d}`;
      continue;
    }
    const bare = /^\/(\d{1,5})$/.exec(tok);
    if (bare && Number(bare[1]) >= 1 && run === null) run = `/${Number(bare[1])}`;
  }
  if (run) return run;
  return typeof printRun === "number" && Number.isInteger(printRun) && printRun >= 1 ? `/${printRun}` : null;
}

/** Card.autoGrade (1 to 10, halves allowed) as text, else null. The grade text is never parsed for it. */
export function autoGradeText(v: unknown): string | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 1 && n <= 10 ? String(n) : null;
}

export type Pop = { asOf: string; total: number | null; gem10: number | null; pop9: number | null; gemRate: number | null; source?: string | null };
export type PopSegment = { key: "gem10" | "pop9" | "other"; count: number; label: string };
export type PopView = {
  sentence: string;
  /** Empty when the counts cannot draw a bar (no total, or the parts add up to more than it). */
  segments: PopSegment[];
  barLabel: string;
  caption: string;
};
const count = (n: number | null | undefined): number | null => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : null);
const are = (n: number) => (n === 1 ? "is" : "are");

/**
 * "How rare": the sentence, bar and caption from one CardPop row; null when the row has no count at all.
 * An autograph card's caption carries CardPop.source word for word and nothing here speaks about dual grades.
 */
export function popView(pop: Pop | null | undefined, isAuto = false): PopView | null {
  if (!pop) return null;
  const total = count(pop.total), gem10 = count(pop.gem10), pop9 = count(pop.pop9);
  if (total === null && gem10 === null && pop9 === null) return null;
  const grades = [gem10 === null ? null : `${gem10} ${are(gem10)} PSA 10`, pop9 === null ? null : `${pop9} ${are(pop9)} PSA 9`].filter(Boolean).join(" and ");
  const sentence = [total === null ? null : `PSA has graded ${total}.`, grades ? `${grades}.` : null].filter(Boolean).join(" ");
  const segments: PopSegment[] = [];
  if (total !== null && total > 0 && gem10 !== null && gem10 + (pop9 ?? 0) <= total) {
    const other = total - gem10 - (pop9 ?? 0);
    if (gem10 > 0) segments.push({ key: "gem10", count: gem10, label: `${gem10} × PSA 10` });
    if (pop9 !== null && pop9 > 0) segments.push({ key: "pop9", count: pop9, label: `${pop9} × 9` });
    if (other > 0) segments.push({ key: "other", count: other, label: `${other} other` });
  }
  const barLabel = total !== null && gem10 !== null ? `Population bar: ${gem10} of ${total} graded copies ${are(gem10)} PSA 10${pop9 !== null ? `, ${pop9} ${are(pop9)} PSA 9` : ""}` : sentence;
  const rate = typeof pop.gemRate === "number" && Number.isFinite(pop.gemRate) && pop.gemRate >= 0 && pop.gemRate <= 1 ? `${Math.round(pop.gemRate * 100)}% gem. ` : "";
  const src = isAuto && typeof pop.source === "string" && pop.source.trim() !== "" ? ` Source: ${pop.source}.` : "";
  return { sentence, segments, barLabel, caption: `${rate}Pop report, ${fmtDay(pop.asOf)}.${src}` };
}

/** Share card: what the gold part of the bar says. "One of N" only for a non-autograph card that is itself a PSA 10. */
export function sharePopLabel(pop: Pop | null | undefined, gradeLabel: string, isAuto = false): string | null {
  const gem10 = count(pop?.gem10);
  if (gem10 === null || gem10 === 0) return null;
  if (!isAuto && gradeLabel === "PSA 10" && gem10 > 1) return `One of ${gem10} PSA 10s`;
  return `${gem10} × PSA 10`;
}

export type BoardLine = { label: string; ref: string | null; href: string | null };
const COMMITTED: Record<string, string> = { ebay: "Listed on eBay", veriswap: "Out on a Veriswap offer" };

/**
 * "On the board": where the card is committed (Card.committedTo with committedRef) or that it is sold. Empty = no
 * block. A sold card shows only "Sold". Unknown committedTo values show nothing.
 */
export function boardLines(c: { status: string; committedTo?: string | null; committedRef?: string | null; soldOn?: string | null }): BoardLine[] {
  if (c.status === "sold") return [{ label: "Sold", ref: c.soldOn ? fmtDay(c.soldOn) : null, href: null }];
  const label = typeof c.committedTo === "string" ? COMMITTED[c.committedTo.trim().toLowerCase()] : undefined;
  if (!label) return [];
  const ref = typeof c.committedRef === "string" && c.committedRef.trim() !== "" ? c.committedRef.trim() : null;
  return [{ label, ref, href: ref && /^https:\/\//i.test(ref) ? ref : null }];
}

export type ShareCard = {
  id: string; player: string; cardLine: string; imagePath: string | null;
  serial: string | null; cardGrade: string; autoGrade: string | null; kitNumber: number | null;
  pop: { label: string | null; segments: PopSegment[]; barLabel: string; caption: string } | null;
  /** The closing line. A protected card (Card.protected: never sold or traded) carries no invitation to buy or trade;
   *  null when the protected flag could not be read, so no line is shown at all. */
  cta: string | null;
};
export const SHARE_CTA = "DM @futball_kollection to buy or trade";
export const SHARE_PERSONAL = "Personal collection · not for sale";
type ShareRow = { id: string; status: string; item: string; player: string | null; grader: string | null; grade: string | null; imagePath: string | null; isAuto?: boolean | null; autoGrade?: number | string | null; printRun?: number | null; protected?: boolean | null };

/**
 * The share card's fields, built from a whitelist: identity, grade, serial, kit number and population. A price, value,
 * cost, ledger row, note or cert can not get in because none is read here. A sold card has no share card (null).
 */
export function toShareCard(row: ShareRow, pop: Pop | null, kitNumber: number | null, protectedKnown = true): ShareCard | null {
  if (row.status === "sold") return null;
  const gradeLabel = row.grader && row.grade ? `${row.grader} ${row.grade}` : row.status === "at_grader" ? "At PSA" : "Raw";
  const isAuto = row.isAuto === true;
  const v = popView(pop, isAuto);
  const total = count(pop?.total);
  return {
    id: row.id, player: row.player ?? "Unknown", cardLine: row.item, imagePath: row.imagePath,
    serial: serialOf(row.item, row.printRun), cardGrade: gradeLabel, autoGrade: autoGradeText(row.autoGrade),
    kitNumber: typeof kitNumber === "number" && Number.isInteger(kitNumber) && kitNumber >= 1 && kitNumber <= 99 ? kitNumber : null,
    cta: !protectedKnown ? null : row.protected === true ? SHARE_PERSONAL : SHARE_CTA,
    pop: v && pop ? {
      label: sharePopLabel(pop, gradeLabel, isAuto), segments: v.segments, barLabel: v.barLabel,
      caption: `${total !== null ? `${total} graded by PSA. ` : ""}Pop report, ${fmtDay(pop.asOf)}.${isAuto && pop.source ? ` Source: ${pop.source}.` : ""}`,
    } : null,
  };
}

/** R5 Open Graph image for the share card: built only from the share card's own whitelist (toShareCard), so a price,
 * value, cost, cert or note cannot reach it. No share card (unknown id, sold card) = null = no image. The image never
 * carries an invitation to buy or trade: a protected card says "Personal collection", and when the protected flag
 * could not be read (cta null) it says nothing, like the page. */
export type OgCard = { player: string; cardLine: string; grade: string; serial: string | null; tag: string | null; imagePath: string | null; alt: string };

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export function ogCard(c: ShareCard | null | undefined): OgCard | null {
  if (!c) return null;
  const grade = [c.cardGrade, c.autoGrade ? `Auto ${c.autoGrade}` : null].filter(Boolean).join(" · ");
  return {
    player: clip(c.player, 40), cardLine: clip(c.cardLine, 120), grade, serial: c.serial,
    tag: c.cta === SHARE_PERSONAL ? "Personal collection" : null,
    imagePath: c.imagePath, alt: `${c.player}, ${c.cardLine}, ${grade}`,
  };
}

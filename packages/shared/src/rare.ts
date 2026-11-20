/**
 * R3 rare flag (Karim, Nov 19 2026, card-comps "Rare cards"): a card is rare when its print run is 10 or less, it is a
 * dual 10 (grade 10 and auto grade 10), or its population at its grade is 3 or less (pop optional, from the job).
 * A flag only: it never changes a value.
 */
export const RARE_PRINT_RUN = 10;
export const RARE_POP = 3;

export interface RareInput {
  printRun?: number | null;
  autoGrade?: number | null;
  /** The card's grade: 10, "10" or "PSA 10". */
  grade?: number | string | null;
  /** Population at the card's grade (PSA pop). */
  pop?: number | null;
}

const gradeNum = (g: RareInput["grade"]): number | null => {
  if (typeof g === "number") return Number.isFinite(g) ? g : null;
  const m = typeof g === "string" ? g.match(/(\d{1,2}(?:\.\d)?)\s*$/) : null;
  return m ? Number(m[1]) : null;
};
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function isRare({ printRun, autoGrade, grade, pop }: RareInput): { rare: boolean; why: string[] } {
  const why: string[] = [];
  const run = num(printRun);
  if (run !== null && run > 0 && run <= RARE_PRINT_RUN) why.push(run === 1 ? "1 of 1" : `/${run}`);
  if (gradeNum(grade) === 10 && num(autoGrade) === 10) why.push("dual 10");
  const p = num(pop);
  if (p !== null && p >= 0 && p <= RARE_POP) why.push(`pop ${p}`);
  return { rare: why.length > 0, why };
}

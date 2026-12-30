/** Outside data (database, API, settings) -> a number, or null when it is missing or not one. Never 0 for "not there". */
export function numberOrNull(v: unknown): number | null {
  if (typeof v !== "number" && (typeof v !== "string" || !v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** R5 UAT only: UAT_DELAY_MS=<ms> holds a page's data back so its loading.tsx can be seen and photographed on the
 * instant local fixtures. Never in production (no wait at all there), and never more than five seconds. */
export function uatDelayMs(env: Record<string, string | undefined> = process.env): number {
  if (env.NODE_ENV === "production") return 0;
  const n = Number(env.UAT_DELAY_MS);
  return Number.isFinite(n) && n > 0 ? Math.min(5000, Math.round(n)) : 0;
}
export const uatDelay = (): Promise<void> => { const ms = uatDelayMs(); return ms ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve(); };

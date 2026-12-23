/** R5 card photo: the pure maths behind the loupe, the tilt, the glare, the larger image source and the count-up.
 * No DOM and no dependencies, so node --test runs it directly. */

export type Box = { left: number; top: number; width: number; height: number };
export const LOUPE_SCALE = 2.5;
export const MAX_TILT = 6;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Pointer position inside the photo as percentages (0 to 100), for transform-origin. A box with no size = the centre. */
export function originPercent(box: Box, clientX: number, clientY: number): { x: number; y: number } {
  if (!(box.width > 0) || !(box.height > 0)) return { x: 50, y: 50 };
  const pct = (v: number, start: number, size: number) => Math.round(clamp(((v - start) / size) * 100, 0, 100) * 10) / 10;
  return { x: pct(clientX, box.left, box.width), y: pct(clientY, box.top, box.height) };
}

/** Tilt in degrees for a pointer position (percent): the card leans toward the pointer, never past `max`. */
export function tiltFor(xPct: number, yPct: number, max = MAX_TILT): { rx: number; ry: number } {
  const m = clamp(max, 0, MAX_TILT);
  const k = (p: number) => (clamp(p, 0, 100) - 50) / 50;
  const r = (n: number) => Math.round(n * 100) / 100 + 0; // + 0: no negative zero
  return { rx: r(-k(yPct) * m), ry: r(k(xPct) * m) };
}

/** R7: tilt and glare are off wherever the loupe is on. Both answer to the same hover, so a photo with the loupe never
 * tilts (the drawer photo); a photo without it does (the share card). At rest nothing tilts either way. */
export const tiltOn = (tilt: boolean, loupe: boolean): boolean => tilt && !loupe;

/**
 * The larger version of a small image variant, or the same address when there is none. Only one rule is known to be
 * true: eBay serves the same photo at s-l1600 (tools/grade-screen screen_listings.py). Vault photos (/cards/<id>.webp),
 * PSA scans and data: images have one size and are returned as they are.
 */
export function largerSrc(src: string): string {
  const m = /^(https:\/\/i\.ebayimg\.com\/.*\/s-l)(\d+)(\.[a-z]+)$/i.exec(src);
  return m && Number(m[2]) < 1600 ? `${m[1]}1600${m[3]}` : src;
}

/** Count-up value at progress k (0 to 1), ease-out. Ends exactly on `to`; a progress that is not a number = `to`. */
export function countAt(from: number, to: number, k: number): number {
  if (!Number.isFinite(k) || k >= 1) return to;
  if (k <= 0) return from;
  return from + (to - from) * (1 - Math.pow(1 - k, 4));
}

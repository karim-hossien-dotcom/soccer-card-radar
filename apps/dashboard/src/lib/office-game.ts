/** O2: the Office as a game. Who you are, where a desk leads, and what is remembered. Pure: storage is handed in. */
import type { StationId } from "./office";

export type Look = { skin: string; hair: string; shirt: string; style: "short" | "bun" | "cap" | "long" | "curly" };
/** Made-up people in plain kits: no real player, club, crest or number. */
export const AVATARS = [
  { id: "green", label: "Short dark hair, green kit", skin: "#C98F62", hair: "#2A1B12", shirt: "#0A6B48", style: "short" },
  { id: "red", label: "Curly black hair, red kit", skin: "#6B432A", hair: "#16130F", shirt: "#B3261E", style: "curly" },
  { id: "gold", label: "Red hair in a bun, gold kit", skin: "#F0C7A2", hair: "#9A4A1D", shirt: "#C9A227", style: "bun" },
  { id: "blue", label: "Long brown hair, blue kit", skin: "#D9A273", hair: "#4A2414", shirt: "#35556B", style: "long" },
  { id: "orange", label: "Red cap, orange kit", skin: "#8A5A3A", hair: "#16130F", shirt: "#D0632B", style: "cap" },
  { id: "white", label: "Short fair hair, white kit", skin: "#E8B992", hair: "#B98436", shirt: "#FFF8E6", style: "short" },
] as const satisfies readonly (Look & { id: string; label: string })[];
export type AvatarId = (typeof AVATARS)[number]["id"];
export type Avatar = { look: AvatarId; name: string };

export const NAME_MAX = 20;
export const DEFAULT_AVATAR: Avatar = { look: "green", name: "Coach" };
export const cleanName = (s: unknown): string =>
  [...(typeof s === "string" ? s : "").replace(/[\p{C}\s]+/gu, " ").trim()].slice(0, NAME_MAX).join("").trim() || DEFAULT_AVATAR.name;

export type Door = { label: string; href: string; outside: boolean };
const tab = (label: string, href: string): Door => ({ label, href, outside: false });
const COMMAND_CENTER: Door = { label: "Command Center", href: "https://claude.ai/artifact/XFtBXucN6SsNdsLF7TLc3r", outside: true };
/** What a desk opens, named as in the menu. Desks without a page of their own open the Command Center in a new tab. */
export const DOORS: Record<StationId, Door> = {
  prices: tab("Squad", "/collection"), players: tab("Scout", "/scout"), photos: tab("Grading room", "/grading"), watchlist: tab("Targets", "/snipe"),
  ebay: COMMAND_CENTER, veriswap: COMMAND_CENTER, social: COMMAND_CENTER, front: COMMAND_CENTER,
};

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const AVATAR = "office-avatar", DESK = "office-desk";
// `store` is a function: with site data blocked, even reading window.localStorage throws.
function read(store: () => Store, key: string): string | null { try { return store().getItem(key); } catch { return null; } }
function write(store: () => Store, key: string, value: string | null) {
  try { if (value === null) store().removeItem(key); else store().setItem(key, value); } catch { /* remembered for this visit only */ }
}
/** null = nobody chosen yet, or something unreadable: the picker opens. */
export function loadAvatar(store: () => Store): Avatar | null {
  try {
    const v = JSON.parse(read(store, AVATAR) ?? "null") as { look?: unknown; name?: unknown } | null;
    const look = AVATARS.find((a) => a.id === v?.look)?.id;
    return look ? { look, name: cleanName(v?.name) } : null;
  } catch { return null; }
}
export const saveAvatar = (store: () => Store, a: Avatar) => write(store, AVATAR, JSON.stringify(a));
/** The desk you stand at, so that coming back to the Office puts you there. */
export const loadDesk = (store: () => Store): StationId | null => { const id = read(store, DESK); return id && Object.hasOwn(DOORS, id) ? (id as StationId) : null; };
export const saveDesk = (store: () => Store, id: StationId | null) => write(store, DESK, id);

/** Thumb pad: the thumb's offset from the middle as a push of at most 1 (x right, y ahead). A resting thumb does nothing. */
export function push(dx: number, dy: number, radius: number): { x: number; y: number } {
  const d = Math.hypot(dx, dy);
  if (d < radius * 0.18) return { x: 0, y: 0 };
  const k = 1 / Math.max(d, radius);
  return { x: dx * k, y: dy === 0 ? 0 : -dy * k };
}

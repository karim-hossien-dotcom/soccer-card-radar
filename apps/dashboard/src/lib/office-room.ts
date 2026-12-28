/**
 * O1: the Office floor plan in metres (x right, z towards the entrance), walking and routes. Pure, no 3D library.
 * Two rows of four cubicles, all facing the back wall, with an aisle up the middle and a lane in front of each row.
 */
import type { StationId } from "./office";

export type Pt = { x: number; z: number };
export type Box = { x0: number; x1: number; z0: number; z1: number };

export const ROOM: Box = { x0: -9, x1: 9, z0: -8, z1: 6.5 };
export const RADIUS = 0.3;
export const ENTRANCE: Pt = { x: 0, z: 5 };
/** Cubicle size; `back` is the z of its back partition, the open side is at back + DEPTH. */
export const WIDTH = 3.5;
export const DEPTH = 2.6;
export const DESK = 0.95;

const COLS = [-6.3, -2.75, 2.75, 6.3];
const ROWS = [{ back: -7.4, lane: -3.1 }, { back: -1.6, lane: 2.7 }];
const ORDER: StationId[] = ["prices", "players", "photos", "watchlist", "ebay", "veriswap", "social", "front"];
export type Cubicle = { id: StationId; x: number; back: number; lane: number };
export const CUBICLES: Cubicle[] = ORDER.map((id, i) => ({ id, x: COLS[i % 4]!, ...ROWS[Math.floor(i / 4)]! }));
export const cubicle = (id: StationId): Cubicle => CUBICLES.find((c) => c.id === id)!;

/** Where a visitor stands, facing the monitors. A narrow (phone) view stands closer and square to the screen. */
export const standAt = (id: StationId, narrow = false): Pt => {
  const c = cubicle(id);
  return narrow ? { x: c.x + 0.4, z: c.back + 2.6 } : { x: c.x - 0.1, z: c.back + 2.8 };
};

/** Furniture on the open floor, also drawn by the scene. */
export const FURNITURE = {
  bench: { x0: -8.6, x1: -7.8, z0: 3.2, z1: 5.6 },
  shelf: { x0: 8.2, x1: 8.8, z0: 2.8, z1: 5.6 },
} satisfies Record<string, Box>;

export const OBSTACLES: Box[] = [
  ...CUBICLES.flatMap(({ x, back }) => {
    const l = x - WIDTH / 2, r = x + WIDTH / 2;
    return [
      { x0: l, x1: r, z0: back - 0.05, z1: back + DESK }, // back partition and desk
      { x0: l, x1: l + 0.08, z0: back, z1: back + DEPTH },
      { x0: r - 0.08, x1: r, z0: back, z1: back + DEPTH },
      { x0: x - 1.35, x1: x - 0.6, z0: back + DESK, z1: back + 1.65 }, // the figure on its chair
    ];
  }),
  ...Object.values(FURNITURE),
];

export const free = (p: Pt): boolean =>
  p.x >= ROOM.x0 + RADIUS && p.x <= ROOM.x1 - RADIUS && p.z >= ROOM.z0 + RADIUS && p.z <= ROOM.z1 - RADIUS &&
  !OBSTACLES.some((b) => p.x > b.x0 - RADIUS && p.x < b.x1 + RADIUS && p.z > b.z0 - RADIUS && p.z < b.z1 + RADIUS);

/** One walking step. A blocked direction is dropped, so the walker slides along a wall instead of sticking to it. */
export function walk(p: Pt, dx: number, dz: number): Pt {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1)); // small steps: a slow frame cannot jump a partition
  let { x, z } = p;
  for (let i = 0; i < n; i++) {
    if (free({ x: x + dx / n, z })) x += dx / n;
    if (free({ x, z: z + dz / n })) z += dz / n;
  }
  return { x, z };
}

/** Corner points from `from` to `to` along the lanes and the middle aisle. */
export function route(from: Pt, to: Pt): Pt[] {
  const laneOf = (p: Pt) => (p.z < ROWS[1]!.back ? ROWS[0]!.lane : ROWS[1]!.lane);
  const a = laneOf(from), b = laneOf(to);
  const pts: Pt[] = [from];
  const x = from.z > 3 ? Math.max(-7.4, Math.min(7.4, from.x)) : from.x; // out from behind the bench or the shelf first
  pts.push({ x, z: from.z }, { x, z: a });
  if (a !== b) pts.push({ x: 0, z: a }, { x: 0, z: b });
  pts.push({ x: to.x, z: b }, to);
  return pts.filter((p, i) => !i || Math.hypot(p.x - pts[i - 1]!.x, p.z - pts[i - 1]!.z) > 0.01);
}

/** The desk the walker is standing at, if any. `current` holds on a little longer, so the panel does not flicker. */
export function deskAt(p: Pt, current: StationId | null): StationId | null {
  for (const c of CUBICLES) {
    const reach = c.id === current ? 0.5 : 0;
    if (Math.abs(p.x - c.x) < WIDTH / 2 + reach / 2 && p.z > c.back && p.z < c.back + 3 + reach) return c.id;
  }
  return null;
}

// O2: what the camera behind the visitor must not look through: each back partition with its sign and monitors.
const TALL: Box[] = CUBICLES.map(({ x, back }) => ({ x0: x - WIDTH / 2, x1: x + WIDTH / 2, z0: back - 0.15, z1: back + 0.5 }));
/** How far behind `p` the camera can sit, up to `want`, when it looks along `yaw` (0 = towards the back wall). It may
 * stand outside the front wall, which is not drawn from there. */
export function boom(p: Pt, yaw: number, want: number): number {
  for (let d = 0; d < want; d += 0.05) {
    const x = p.x + Math.sin(yaw) * d, z = p.z + Math.cos(yaw) * d;
    if (Math.abs(x) > ROOM.x1 - 0.25 || z < ROOM.z0 + 0.1 || TALL.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) return Math.max(0, d - 0.05);
  }
  return want;
}

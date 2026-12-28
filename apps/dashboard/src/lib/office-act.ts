/**
 * O3: what the worker at a desk does and says, from the desk's job data alone. Pure: no 3D library, no IO.
 * JobRun does not record whether something waits for Karim's yes, so no act and no bubble says so.
 */
import type { DeskState, Screen, Station } from "./office";

/** type = running, ask = open items, rest = complete, stuck = stalled, wait = no run yet; cheer and wave are short. */
export type Act = "type" | "ask" | "rest" | "stuck" | "wait" | "cheer" | "wave";
export const ACT: Record<DeskState, Act> = { running: "type", open: "ask", complete: "rest", stalled: "stuck", none: "wait" };
/** Seconds a short act lasts, and how long its "Done" stays up after one. */
export const CHEER_S = 4, WAVE_S = 3, DONE_S = 12;

const done = (s: Station, sc: Screen) => (s.screens.length > 1 ? `${sc.label} done` : "Done");
/** The words over a worker. Only what needs a look or is new: a running, resting or waiting desk says nothing. */
export function bubble(s: Station): string {
  if (s.state === "open" || s.state === "stalled") return s.short;
  const sc = s.state === "complete" && s.screens.find((x) => x.fresh);
  return sc ? done(s, sc) : "";
}
/** What to cheer about: a job that turned complete since `before`; without a `before` (the page opens), one that finished within the hour. */
export function news(before: Station | null, s: Station): string {
  const sc = s.screens.find((x, i) => {
    const old = before?.screens[i];
    return x.state === "complete" && (old ? old.state !== "complete" || old.last?.finishedAt !== x.last?.finishedAt : x.fresh);
  });
  return sc ? done(s, sc) : "";
}

/**
 * One pose of a seated figure that faces -z with its right hand at +x, in metres and radians. turn = the swivel chair;
 * lean < 0 = forward; look/nod/tilt = the head on top of that (left, up, towards its left shoulder); l and r = the hands; mug = raised to drink (0 to 1).
 */
export type Pose = readonly [turn: number, lean: number, look: number, nod: number, tilt: number, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, mug: number];

const LAP = 0.7;
/** 0 to 1 and back: up at `a`, down again at `b`, half a second each way. */
const during = (t: number, a: number, b: number) => { const f = (x: number) => { const u = Math.max(0, Math.min(1, x * 2)); return u * u * (3 - 2 * u); }; return f(t - a) * (1 - f(t - b)); };
const mix = (a: number, b: number, u: number) => a * (1 - u) + b * u;
export const blend = (a: Pose, b: Pose, u: number): Pose => a.map((v, i) => mix(v, b[i]!, u)) as unknown as Pose;

/** `t` in seconds; `toward` = how far the chair would have to turn to face the visitor. */
export function pose(act: Act, t: number, toward = 0): Pose {
  const breath = Math.sin(t * 1.6) * 0.012, sway = Math.sin(t * 0.5);
  switch (act) {
    case "type": {
      const tap = (n: number) => 0.05 * Math.max(0, Math.sin(t * 15 + n * 2.6)) * (0.45 + 0.55 * Math.sin(t * 1.9 + n) ** 2);
      return [0, -0.24 + breath, sway * 0.12, 0.1 + 0.03 * Math.sin(t * 2.3), 0, -0.13 + 0.03 * Math.sin(t * 5), 0.83 + tap(0), -0.58, 0.13 + 0.03 * Math.sin(t * 4.3), 0.83 + tap(1), -0.58, 0];
    }
    case "ask": return [-1.35, breath, -0.45 + sway * 0.12, 0.05, 0, -0.12, LAP, -0.22, 0.33 + 0.03 * Math.sin(t * 2.2), 1.62 + 0.02 * Math.sin(t * 3), -0.03, 0];
    case "rest": return [-0.3, 0.09 + breath, sway * 0.4, 0.04, 0, -0.07, LAP, -0.2, 0.07, LAP + 0.01, -0.22, 0];
    case "stuck": {
      const s = during(t % 7, 3, 6), rub = Math.sin(t * 13) * 0.03 * s; // cheek in hand, then scratching the head
      return [-0.5, -0.24 + breath, sway * 0.1, mix(-0.18, 0, s), mix(-0.2, 0.1, s), -0.12, 0.83, -0.46, mix(0.16, 0.14 + rub, s), mix(1.22, 1.53, s), mix(-0.3, -0.16 + rub, s), 0];
    }
    case "wait": {
      const s = during(t % 9, 5, 7.5);
      return [-0.45, mix(0.04, 0.08, s) + breath, sway * 0.6 * (1 - s), 0.18 * s, 0, -0.1, LAP, -0.22, mix(0.17, 0.05, s), mix(0.9, 1.21, s), mix(-0.36, -0.26, s), s];
    }
    case "cheer": {
      const up = 0.5 + 0.5 * Math.sin(t * 9);
      return [-1.7, 0.06 - 0.05 * up, -0.3, 0.16, 0, -0.36, 1.42 + 0.2 * up, -0.05, 0.36, 1.42 + 0.2 * up, -0.05, 0];
    }
    case "wave": return [toward * 0.8, 0.02 + breath, toward * 0.2, 0.12, 0, -0.12, LAP, -0.22, 0.42 + 0.15 * Math.sin(t * 10), 1.56, -0.08, 0];
  }
}

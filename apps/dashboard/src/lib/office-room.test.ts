import { test } from "node:test";
import assert from "node:assert/strict";
import { STATIONS } from "./office.ts";
import { CUBICLES, ENTRANCE, OBSTACLES, RADIUS, ROOM, boom, deskAt, free, route, standAt, walk, type Pt } from "./office-room.ts";

test("one cubicle per station, in the station order; none overlap; all inside the room", () => {
  assert.deepEqual(CUBICLES.map((c) => c.id), STATIONS.map((s) => s.id));
  for (const b of OBSTACLES) assert.ok(b.x0 >= ROOM.x0 && b.x1 <= ROOM.x1 && b.z0 >= ROOM.z0 && b.z1 <= ROOM.z1);
});

test("the entrance and both standing places at every desk are free floor, and the desk knows its visitor", () => {
  assert.ok(free(ENTRANCE));
  assert.equal(deskAt(ENTRANCE, null), null);
  for (const { id } of CUBICLES) for (const narrow of [false, true]) {
    assert.ok(free(standAt(id, narrow)), `${id} ${narrow}`);
    assert.equal(deskAt(standAt(id, narrow), null), id);
  }
});

test("every route, from the entrance and between all desks, stays on free floor", () => {
  const from: Pt[] = [ENTRANCE, { x: -8.2, z: 6.1 }, { x: 8.5, z: 6.1 }, { x: -2.75, z: -2 }, ...CUBICLES.map((c) => standAt(c.id))];
  for (const a of from) for (const c of CUBICLES) {
    const pts = route(a, standAt(c.id));
    assert.deepEqual(pts.at(-1), standAt(c.id));
    for (let i = 1; i < pts.length; i++) for (let u = 0; u <= 1; u += 0.02) {
      const p = { x: pts[i - 1]!.x + (pts[i]!.x - pts[i - 1]!.x) * u, z: pts[i - 1]!.z + (pts[i]!.z - pts[i - 1]!.z) * u };
      assert.ok(free(p), `to ${c.id}: blocked at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    }
  }
});

test("walking never leaves the room or enters a desk, even with a huge step", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let p = ENTRANCE;
  for (let i = 0; i < 4000; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * (i % 50 ? 0.4 : 30);
    p = walk(p, Math.cos(a) * d, Math.sin(a) * d);
    assert.ok(free(p), `step ${i}: ${p.x}, ${p.z}`);
  }
  assert.ok(Math.abs(walk(ENTRANCE, 0, 100).z - (ROOM.z1 - RADIUS)) < 0.11);
});

test("walking into a wall at an angle slides along it", () => {
  const p = walk({ x: 0, z: ROOM.z1 - RADIUS - 0.01 }, 1, 1);
  assert.ok(p.x > 0.9 && p.z <= ROOM.z1 - RADIUS);
});

test("the camera keeps its distance in the open and never passes a back partition or a side wall", () => {
  assert.equal(boom(ENTRANCE, 0, 3.8), 3.8); // outside the front wall is allowed
  const lane = boom({ x: 2.75, z: -3.1 }, 0, 3.8); // behind the front row
  assert.ok(lane > 1 && -3.1 + lane < -1.7, String(lane));
  assert.ok(8 + boom({ x: 8, z: 1.5 }, Math.PI / 2, 3.8) < ROOM.x1 - 0.2);
  for (const { id } of CUBICLES) assert.ok(boom(standAt(id), 0, 2.4) > 2.3, id);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { STATIONS } from "./office.ts";
import { tabs } from "./nav.ts";
import { AVATARS, DEFAULT_AVATAR, DOORS, NAME_MAX, cleanName, loadAvatar, loadDesk, push, saveAvatar, saveDesk } from "./office-game.ts";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const blocked = () => { throw new Error("SecurityError"); };

test("four to six looks, all different, and the default is one of them", () => {
  assert.ok(AVATARS.length >= 4 && AVATARS.length <= 6);
  assert.equal(new Set(AVATARS.map((a) => a.id)).size, AVATARS.length);
  assert.ok(AVATARS.some((a) => a.id === DEFAULT_AVATAR.look));
});

test("a name is trimmed, cut and never empty; markup stays plain characters", () => {
  assert.equal(cleanName("  Sam \n Lee "), "Sam Lee");
  for (const empty of ["", "   ", "\u200b", null, 7]) assert.equal(cleanName(empty), "Coach");
  assert.equal(cleanName("<b>x</b>"), "<b>x</b>");
  assert.equal([...cleanName("⚽".repeat(50))].length, NAME_MAX);
});

test("the character is remembered; nothing, rubbish or an unknown look means choose again", () => {
  const s = memory();
  assert.equal(loadAvatar(() => s), null);
  saveAvatar(() => s, { look: "blue", name: "Sam" });
  assert.deepEqual(loadAvatar(() => s), { look: "blue", name: "Sam" });
  for (const bad of ["{", "null", "7", '{"look":"nobody"}']) { s.setItem("office-avatar", bad); assert.equal(loadAvatar(() => s), null); }
  s.setItem("office-avatar", '{"look":"red"}');
  assert.deepEqual(loadAvatar(() => s), { look: "red", name: "Coach" });
});

test("the desk is remembered until you leave it; an unknown one is ignored", () => {
  const s = memory();
  saveDesk(() => s, "ebay"); assert.equal(loadDesk(() => s), "ebay");
  saveDesk(() => s, null); assert.equal(loadDesk(() => s), null);
  for (const bad of ["nowhere", "toString"]) { s.setItem("office-desk", bad); assert.equal(loadDesk(() => s), null); }
});

test("blocked storage never throws", () => {
  saveAvatar(blocked, DEFAULT_AVATAR); saveDesk(blocked, "ebay");
  assert.equal(loadAvatar(blocked), null);
  assert.equal(loadDesk(blocked), null);
});

test("every desk leads to a menu page under its menu name, or to the Command Center in a new tab", () => {
  assert.deepEqual(Object.keys(DOORS).sort(), STATIONS.map((s) => s.id).sort());
  const inside = Object.entries(DOORS).filter(([, d]) => !d.outside);
  assert.deepEqual(Object.fromEntries(inside.map(([id, d]) => [id, d.href])), { prices: "/collection", players: "/scout", photos: "/grading", watchlist: "/snipe" });
  for (const [, d] of inside) assert.ok(tabs.some((t) => t.label === d.label && t.href === d.href), d.label);
  for (const id of ["ebay", "veriswap", "social", "front"] as const) assert.ok(DOORS[id].outside && DOORS[id].href.startsWith("https://claude.ai/artifact/"));
});

test("thumb pad: still in the middle, up is ahead, never more than a full push", () => {
  assert.deepEqual(push(3, -3, 50), { x: 0, y: 0 });
  assert.deepEqual(push(0, -50, 50), { x: 0, y: 1 });
  assert.deepEqual(push(25, 0, 50), { x: 0.5, y: 0 });
  const far = push(300, 400, 50);
  assert.ok(Math.abs(Math.hypot(far.x, far.y) - 1) < 1e-9 && far.x > 0 && far.y < 0);
});

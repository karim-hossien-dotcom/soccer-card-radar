import { test } from "node:test";
import assert from "node:assert/strict";
import { ACT, blend, bubble, news, pose, type Act } from "./office-act.ts";
import type { DeskState, Screen, Station } from "./office.ts";

const screen = (state: DeskState, o: Partial<Screen> = {}): Screen => ({
  job: "scout", label: "Scout", state, words: "", short: state === "open" ? "32 open" : state === "stalled" ? "Stalled" : "x", next: "", fresh: false,
  last: { status: "", at: "", finishedAt: "Mon, Dec 28, 1:00 PM ET", openCount: 0, summary: "", reportPath: null }, ...o,
});
const desk = (...screens: Screen[]): Station => ({ id: "players", name: "Players", state: screens[0]!.state, short: screens[0]!.short, screens });
const later = { last: { ...screen("complete").last!, finishedAt: "Mon, Dec 28, 3:00 PM ET" } };

test("the bubble says what the data says, and only when it needs a look or is new", () => {
  assert.equal(bubble(desk(screen("open"))), "32 open");
  assert.equal(bubble(desk(screen("stalled"))), "Stalled");
  for (const s of ["running", "complete", "none"] as const) assert.equal(bubble(desk(screen(s))), "");
  assert.equal(bubble(desk(screen("complete", { fresh: true }))), "Done");
  assert.equal(bubble(desk(screen("complete"), screen("complete", { fresh: true, label: "Players" }))), "Players done");
  assert.equal(bubble(desk(screen("open"), screen("complete", { fresh: true }))), "32 open");
});

test("a cheer: finished within the hour when the page opens, later only when a job turns complete", () => {
  const old = desk(screen("complete")), fresh = desk(screen("complete", { fresh: true }));
  assert.equal(news(null, old), "");
  assert.equal(news(null, fresh), "Done");
  assert.equal(news(fresh, fresh), "");
  assert.equal(news(fresh, old), ""); // the hour is over
  for (const s of ["running", "open", "stalled", "none"] as const) {
    assert.equal(news(desk(screen(s)), old), "Done");
    assert.equal(news(old, desk(screen(s))), "");
  }
  assert.equal(news(old, desk(screen("complete", later))), "Done"); // a whole run between two refreshes
  assert.equal(news(desk(screen("open"), screen("running")), desk(screen("open"), screen("complete"))), "Scout done");
});

test("every act keeps moving smoothly and differs from the others; the hands stay in reach", () => {
  const acts: Act[] = [...Object.values(ACT), "cheer", "wave"];
  assert.equal(new Set(acts).size, 7);
  assert.equal(new Set(acts.map((a) => pose(a, 1).map((v) => v.toFixed(1)).join())).size, 7);
  for (const a of acts) for (let t = 0; t < 30; t += 1 / 60) {
    const p = pose(a, t, -2), q = pose(a, t + 1 / 60, -2);
    p.forEach((v, i) => assert.ok(Math.abs(q[i]! - v) < 0.06, `${a} jumps at ${t.toFixed(2)} (${i})`));
    for (const h of [5, 8]) assert.ok(Math.hypot(p[h]!, p[h + 1]! - 1, p[h + 2]!) < 0.85, a);
  }
  assert.deepEqual(blend(pose("rest", 0), pose("cheer", 0), 1), pose("cheer", 0));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { openItems, ageDays, ageLabel, type OpenItemRow } from "./open-items.ts";

// Fixture rows only: made-up titles and ids.
const NOW = new Date("2026-11-12T15:00:00Z");
const row = (o: Partial<OpenItemRow>): OpenItemRow => ({
  id: "i1", job: "prices", cardId: null, title: "Item", reason: "", firstSeen: "2026-11-10T12:00:00Z",
  lastSeen: "2026-11-12T12:00:00Z", closedAt: null, closedHow: null, ...o,
});

test("age in whole days from firstSeen; label singular/plural; never negative", () => {
  assert.equal(ageDays("2026-11-12T14:59:00Z", NOW), 0);
  assert.equal(ageDays("2026-11-11T15:00:00Z", NOW), 1);
  assert.equal(ageDays("2026-11-11T15:00:01Z", NOW), 0);
  assert.equal(ageDays("2026-10-29T15:00:00Z", NOW), 14);
  assert.equal(ageDays("2026-11-13T00:00:00Z", NOW), 0);
  assert.equal(ageLabel(0), "0 days");
  assert.equal(ageLabel(1), "1 day");
  assert.equal(ageLabel(14), "14 days");
});

test("open items oldest first with age; closed items drop off", () => {
  const out = openItems([
    row({ id: "new", title: "New", firstSeen: "2026-11-12T01:00:00Z" }),
    row({ id: "closed", title: "Closed", firstSeen: "2026-10-01T00:00:00Z", closedAt: "2026-11-11T00:00:00Z", closedHow: "comp found" }),
    row({ id: "old", job: "players", title: "Old", firstSeen: "2026-10-29T15:00:00Z", reason: "FBref blocked" }),
    row({ id: "mid", cardId: "c1", title: "Mid", firstSeen: "2026-11-11T10:00:00Z" }),
  ], NOW);
  assert.deepEqual(out.map((i) => i.id), ["old", "mid", "new"]);
  assert.deepEqual(out.map((i) => i.age), ["14 days", "1 day", "0 days"]);
  assert.equal(out[0]!.jobLabel, "Players");
  assert.equal(out[0]!.reason, "FBref blocked");
  assert.equal(out[1]!.cardId, "c1");
});

test("ties broken by job then title; unreadable rows skipped, never throws", () => {
  const t = "2026-11-01T00:00:00Z";
  const out = openItems([
    row({ id: "b", job: "prices", title: "B", firstSeen: t }),
    row({ id: "a", job: "prices", title: "A", firstSeen: t }),
    row({ id: "p", job: "photos", title: "Z", firstSeen: t }),
    row({ id: "bad-date", firstSeen: "nope" }),
    row({ id: "no-title", title: "  " }),
    null as unknown as OpenItemRow,
  ], NOW);
  assert.deepEqual(out.map((i) => i.id), ["p", "a", "b"]);
  assert.doesNotThrow(() => openItems(null, NOW));
  assert.deepEqual(openItems([], NOW), []);
});

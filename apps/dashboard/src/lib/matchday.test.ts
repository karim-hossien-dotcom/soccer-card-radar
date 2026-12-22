import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadMatchday, matchdayFor, kitNumbers, matchdayView, nowChip, fmtLastDay, fmtWeekday, isIsoDay } from "./matchday.ts";

const FULL = {
  updated: "2026-12-21",
  players: {
    "Synthetic Nine": {
      club: "Synthetic Town", kitNumber: 9, status: "Fit",
      last: { date: "2026-12-20", opponent: "Example Rovers", competition: "Test League", minutes: 79, goals: 1, assists: 0 },
      next: { date: "2026-12-27", kickoffET: "11:30 AM", opponent: "Sample United", competition: "Test League", home: true },
      source: "https://www.example.com/players/9",
    },
  },
};

test("a full entry loads as written", () => {
  const md = loadMatchday(FULL);
  assert.equal(md.updated, "2026-12-21");
  assert.deepEqual(matchdayFor(md, "Synthetic Nine"), FULL.players["Synthetic Nine"]);
  assert.deepEqual(kitNumbers(md), { "Synthetic Nine": 9 });
});

test("a missing file shape, an empty players object and a missing player are all fine", () => {
  for (const raw of [null, undefined, 7, "x", [], {}, { players: null }, { players: [] }, { updated: "2026-12-21", players: {} }]) {
    const md = loadMatchday(raw);
    assert.deepEqual(Object.keys(md.players), []);
    assert.equal(matchdayFor(md, "Anyone"), null);
    assert.equal(matchdayView(matchdayFor(md, "Anyone"), md.updated), null);
  }
  assert.equal(matchdayFor(loadMatchday(FULL), "synthetic nine"), null, "the key is Card.player exactly");
  assert.equal(matchdayFor(loadMatchday(FULL), "toString"), null);
  assert.equal(matchdayFor(loadMatchday(FULL), "__proto__"), null);
  assert.equal(matchdayFor(loadMatchday(FULL), null), null);
});

test("the shipped file loads: every kit number in range, every source https, no price-like text", () => {
  const md = loadMatchday(JSON.parse(readFileSync(new URL("../data/matchday.json", import.meta.url), "utf8")));
  assert.ok(md.updated === null || isIsoDay(md.updated));
  for (const p of Object.values(md.players)) assert.ok(p.kitNumber === null || (p.kitNumber >= 1 && p.kitNumber <= 99));
  for (const p of Object.values(md.players)) assert.ok(p.source === null || p.source.startsWith("https://"));
  assert.doesNotMatch(JSON.stringify(md), /[$€£]\s?\d|\bcost\b|\bprice\b|\bpaid\b/i);
});

test("the synthetic UAT file loads and every name in it is marked synthetic", () => {
  const md = loadMatchday(JSON.parse(readFileSync(new URL("../../test/uat/fixtures/r2-matchday.json", import.meta.url), "utf8")));
  assert.ok(Object.keys(md.players).length > 0);
  for (const [name, p] of Object.entries(md.players)) {
    assert.match(name, /^Synthetic /);
    if (p.source) assert.match(p.source, /^https:\/\/([a-z]+\.)?example\.com\//);
  }
});

test("invalid fields become null: nothing is invented or repaired", () => {
  const md = loadMatchday({
    updated: "2026-02-31",
    players: {
      A: { club: 12, kitNumber: "9", status: "", last: { date: "2026-12-20" }, next: { date: "soon", opponent: "X" }, source: "http://example.com/a" },
      B: { kitNumber: 0, last: { date: "2026-12-20", opponent: "X", minutes: 79.5, goals: -1, assists: "2", competition: 4 }, next: { date: "2026-12-27", opponent: "Y", home: "yes", kickoffET: 1130 }, source: "javascript:alert(1)" },
      C: { kitNumber: 100 }, D: { kitNumber: 7.5 }, E: "nope", "": { kitNumber: 4 },
      F: { source: "https://user:pw@example.com/x" },
    },
  });
  assert.equal(md.updated, null);
  assert.deepEqual(md.players.A, { club: null, kitNumber: null, status: null, last: null, next: null, source: null });
  assert.deepEqual(md.players.B!.last, { date: "2026-12-20", opponent: "X", competition: null, minutes: null, goals: null, assists: null });
  assert.deepEqual(md.players.B!.next, { date: "2026-12-27", kickoffET: null, opponent: "Y", competition: null, home: null });
  assert.equal(md.players.B!.kitNumber, null);
  assert.equal(md.players.B!.source, null);
  assert.equal(md.players.C!.kitNumber, null);
  assert.equal(md.players.D!.kitNumber, null);
  assert.equal(md.players.F!.source, null);
  assert.equal("E" in md.players, false);
  assert.equal("" in md.players, false);
  assert.deepEqual(kitNumbers(md), {});
});

test("the Matchday block: last line, next line, status and the source caption", () => {
  const md = loadMatchday(FULL);
  const v = matchdayView(matchdayFor(md, "Synthetic Nine"), md.updated)!;
  assert.deepEqual(v.last, { label: "Last out · Dec 20 · Test League", fixture: "v Example Rovers", right: "79'", detail: "1 G, 0 A" });
  assert.deepEqual(v.next, { label: "Next · Sun Dec 27 · Test League", fixture: "Synthetic Town v Sample United", right: "11:30 AM", detail: "Kick-off in ET" });
  assert.equal(v.status, "Fit");
  assert.equal(v.caption, "Fixtures from example.com, read Dec 21, 2026.");
});

test("the block shows only what is there, and is absent when there is nothing", () => {
  const p = { club: null, kitNumber: 9, status: null, last: null, next: null, source: null };
  assert.equal(matchdayView(p, "2026-12-21"), null, "a kit number alone is not a Matchday block");
  const away = matchdayView({ ...p, club: "Synthetic Town", next: { date: "2026-12-27", kickoffET: null, opponent: "Sample United", competition: null, home: false } }, null)!;
  assert.deepEqual(away.next, { label: "Next · Sun Dec 27", fixture: "Sample United v Synthetic Town", right: null, detail: null });
  assert.equal(away.last, null);
  assert.equal(away.caption, null);
  const noSide = matchdayView({ ...p, next: { date: "2026-12-27", kickoffET: null, opponent: "Sample United", competition: null, home: true } }, "2026-12-21")!;
  assert.equal(noSide.next!.fixture, "v Sample United", "no club in the file: the fixture names only the opponent");
  assert.equal(noSide.caption, "Fixtures read Dec 21, 2026.");
  const status = matchdayView({ ...p, status: "Muscle injury, back early January" }, null)!;
  assert.deepEqual([status.last, status.next, status.status], [null, null, "Muscle injury, back early January"]);
  const mins = matchdayView({ ...p, last: { date: "2026-12-20", opponent: "X", competition: null, minutes: null, goals: null, assists: null } }, null)!;
  assert.deepEqual(mins.last, { label: "Last out · Dec 20, 2026", fixture: "v X", right: null, detail: null }, "no updated day: the year is shown");
});

test("weekday comes from the calendar day", () => {
  assert.equal(fmtWeekday("2026-12-22"), "Tue Dec 22");
  assert.equal(fmtWeekday("2027-01-01"), "Fri Jan 1");
});

test("source line: 'Fixtures from' only with a match; a status-only entry says 'Source:'", () => {
  const p = { club: null, kitNumber: null, status: "Retired", last: null, next: null, source: "https://www.example.com/p/1" };
  assert.equal(matchdayView(p, "2026-12-21")!.caption, "Source: example.com, read Dec 21, 2026.");
  assert.equal(matchdayView(p, null)!.caption, "Source: example.com.");
  assert.equal(matchdayView({ ...p, source: null }, "2026-12-21")!.caption, "Read Dec 21, 2026.");
  assert.equal(matchdayView({ ...p, source: null }, null)!.caption, null);
  const withMatch = { ...p, last: { date: "2026-12-20", opponent: "X", competition: null, minutes: null, goals: null, assists: null } };
  assert.equal(matchdayView(withMatch, "2026-12-21")!.caption, "Fixtures from example.com, read Dec 21, 2026.");
  assert.doesNotMatch(matchdayView(p, "2026-12-21")!.caption!, /Fixtures/);
});

test("a last match more than 60 days before the file's day shows its year", () => {
  assert.equal(fmtLastDay("2026-12-20", "2026-12-21"), "Dec 20");
  assert.equal(fmtLastDay("2026-10-22", "2026-12-21"), "Oct 22", "exactly 60 days: still short");
  assert.equal(fmtLastDay("2026-10-21", "2026-12-21"), "Oct 21, 2026");
  assert.equal(fmtLastDay("2026-04-14", "2026-12-21"), "Apr 14, 2026");
  assert.equal(fmtLastDay("2026-04-14", null), "Apr 14, 2026");
  const p = { club: null, kitNumber: null, status: null, next: null, source: null, last: { date: "2026-04-14", opponent: "X", competition: "Test Cup", minutes: 90, goals: null, assists: null } };
  assert.equal(matchdayView(p, "2026-12-21")!.last!.label, "Last out · Apr 14, 2026 · Test Cup");
});

test("the chip says the club and number in words, marked as today's", () => {
  assert.equal(nowChip({ club: "Synthetic Town", kitNumber: 9 }), "Now: Synthetic Town · No. 9");
  assert.equal(nowChip({ club: "Synthetic Town", kitNumber: null }), "Now: Synthetic Town");
  assert.equal(nowChip({ club: null, kitNumber: 9 }), "Now: No. 9");
  assert.equal(nowChip({ club: null, kitNumber: null }), null);
  assert.equal(nowChip(null), null);
});

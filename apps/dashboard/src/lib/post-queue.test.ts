import { test } from "node:test";
import assert from "node:assert/strict";
import { postLines, postsByCard, postText, shortKind, isIdea, toPostRows, readPostRows, POST_COLS, type PostRow } from "./post-queue.ts";
import { boardLines, toShareCard } from "./squad.ts";

// Synthetic rows only: made-up ids, certs and times.
const NOW = new Date("2026-12-22T15:00:00Z");
const CARD = { id: "card-a", cert: "00005101" };
const row = (id: string, o: Partial<PostRow> = {}): PostRow => ({ id, kind: "Instagram · Story", whenText: "Wed Dec 23, 8:00 PM ET", whenAt: "2026-12-24T01:00:00Z", cert: null, cardId: "card-a", status: "approved", use: null, ...o });

test("posts: a row belongs to the card by cardId or by the card's own cert", () => {
  const rows = [row("p1"), row("p2", { cardId: null, cert: "00005101" }), row("p3", { cardId: "card-b" }), row("p4", { cardId: null, cert: "00005199" }), row("p5", { cardId: null, cert: null })];
  assert.deepEqual(postLines(CARD, rows, NOW).map((l) => l.id), ["p1", "p2"]);
  assert.deepEqual(postLines({ id: "card-c", cert: null }, rows, NOW), [], "a card with no cert never matches a row with no cert");
  assert.deepEqual(postLines({ id: "card-c", cert: " " }, [row("p6", { cardId: null, cert: " " })], NOW), []);
  assert.deepEqual(postLines({ id: "card-c", cert: "0000510" }, rows, NOW), [], "cert match is exact, not a prefix");
  assert.deepEqual(postLines(CARD, [row("p1", { cert: "00005101" }), row("p1")], NOW).length, 1, "the same queue row is listed once");
});

test("posts: only approved, scheduled and pending rows", () => {
  const rows = ["pending", "approved", "scheduled", "posted", "declined", "stale", "missed", "", "APPROVED"].map((status, i) => row(`p${i}`, { status, whenAt: null }));
  assert.deepEqual(postLines(CARD, rows, NOW).map((l) => [l.id, l.status, l.chip]), [["p0", "pending", "Waiting for your OK"], ["p1", "approved", "Approved"], ["p2", "scheduled", "Scheduled"], ["p8", "approved", "Approved"]]);
  assert.deepEqual(postLines(CARD, [row("p", { status: null })], NOW), []);
});

test("posts: a post more than a day old is dropped; a row with no parsed time stays", () => {
  const rows = [
    row("old", { whenAt: "2026-12-21T14:59:59Z" }), row("edge", { whenAt: "2026-12-21T15:00:00Z" }),
    row("yesterday", { whenAt: "2026-12-22T01:00:00Z" }), row("undated", { whenAt: null }), row("garbled", { whenAt: "not a time" }),
  ];
  assert.deepEqual(postLines(CARD, rows, NOW).map((l) => l.id), ["edge", "yesterday", "garbled", "undated"]);
});

test("posts: ordered by time, no time last, at most four", () => {
  const rows = [
    row("n1", { whenAt: null }), row("d3", { whenAt: "2026-12-26T01:00:00Z" }), row("d1", { whenAt: "2026-12-23T01:00:00Z" }),
    row("d2", { whenAt: "2026-12-24T01:00:00+00:00" }), row("d4", { whenAt: "2026-12-27T01:00:00Z" }), row("n0", { whenAt: null }),
  ];
  assert.deepEqual(postLines(CARD, rows, NOW).map((l) => l.id), ["d1", "d2", "d3", "d4"]);
  assert.deepEqual(postLines(CARD, rows.filter((r) => r.id !== "d4" && r.id !== "d3"), NOW).map((l) => l.id), ["d1", "d2", "n0", "n1"]);
});

test("posts: ideas are never shown", () => {
  const rows = [row("i1", { kind: "Idea" }), row("i2", { kind: "Idea · Reel" }), row("i3", { kind: "idea: carousel" }), row("i4", { use: "idea" }), row("i5", { use: " Idea " }), row("ok", { kind: "Instagram · Reel", use: "post" })];
  assert.deepEqual(postLines(CARD, rows, NOW).map((l) => l.id), ["ok"]);
  assert.ok(isIdea({ kind: " Idea" }) && !isIdea({ kind: "Reel idea", use: null }) && !isIdea({}));
});

test("posts: the line is whenText as written and the kind after the dot; no caption, title or link", () => {
  assert.equal(shortKind("Instagram · Story"), "Story");
  assert.equal(shortKind("Reel"), "Reel");
  assert.equal(shortKind("Instagram ·  "), "Instagram");
  assert.equal(shortKind("Instagram · Reel · Remix"), "Reel · Remix");
  assert.equal(shortKind(null), "");
  const [l] = postLines(CARD, [{ ...row("p1", { whenText: "  sometime Wed evening " }), title: "SECRET TITLE", card: "SECRET CARD TEXT", caption: "SECRET CAPTION", url: "https://www.example.com/x" } as PostRow], NOW);
  assert.deepEqual(l, { id: "p1", when: "sometime Wed evening", kind: "Story", status: "approved", chip: "Approved" });
  assert.equal(postText(l!), "sometime Wed evening · Story");
  assert.doesNotMatch(JSON.stringify(l), /SECRET|example\.com/);
  assert.equal(postText(postLines(CARD, [row("p2", { whenText: null })], NOW)[0]!), "Story", "no whenText: no time is made up from whenAt");
  assert.equal(postText(postLines(CARD, [row("p3", { kind: null })], NOW)[0]!), "Wed Dec 23, 8:00 PM ET");
  assert.deepEqual(postLines(CARD, [row("p4", { kind: null, whenText: null })], NOW), []);
  assert.doesNotMatch(POST_COLS, /title|card\b|caption|media|url/);
});

test("posts: per card map holds only cards with lines", () => {
  const cards = [CARD, { id: "card-b", cert: null }, { id: "card-c", cert: "00005103" }];
  const by = postsByCard(cards, [row("p1"), row("p2", { cardId: null, cert: "00005103", status: "pending" }), row("p3", { cardId: "card-b", status: "posted" })], NOW);
  assert.deepEqual(Object.keys(by), ["card-a", "card-c"]);
  assert.deepEqual(postsByCard(cards, [], NOW), {});
});

test("posts: rows are coerced; junk is dropped", () => {
  assert.deepEqual(toPostRows(null), []);
  assert.deepEqual(toPostRows({ rows: [] }), []);
  assert.deepEqual(toPostRows([null, 3, {}, { id: "" }, { id: "p1", kind: 5, whenText: " x ", status: "approved", title: "t" }]), [{ id: "p1", kind: null, whenText: "x", whenAt: null, cert: null, cardId: null, status: "approved", use: null }]);
});

test("posts: a missing table or any read error gives no rows and no error", async () => {
  const logged: string[] = [];
  const log = (m: string) => logged.push(m);
  assert.deepEqual(await readPostRows(async () => ({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.PostQueue' in the schema cache" } }), log), []);
  assert.deepEqual(await readPostRows(async () => ({ data: null, error: { code: "42P01", message: 'relation "public.PostQueue" does not exist' } }), log), []);
  assert.deepEqual(await readPostRows(async () => ({ data: null, error: { code: "42501", message: "permission denied for table PostQueue" } }), log), []);
  assert.deepEqual(await readPostRows(async () => { throw new Error("fetch failed"); }, log), []);
  assert.deepEqual(await readPostRows(() => Promise.reject(new Error("Supabase env vars missing")), log), []);
  assert.equal(logged.length, 5);
  assert.deepEqual((await readPostRows(async () => ({ data: [row("p1")], error: null }))).map((r) => r.id), ["p1"]);
  assert.deepEqual(await readPostRows(async () => ({ data: "nope", error: null })), []);
});

test("On the board is unchanged by posts, and the share card carries none", () => {
  assert.deepEqual(boardLines({ status: "graded", posts: [{ id: "p1" }] } as never), [], "post lines are a separate list: boardLines stays eBay / Veriswap / Sold");
  const share = toShareCard({ id: "card-a", status: "graded", item: "SYNTHETIC CARD", player: "Synthetic Nine", grader: "PSA", grade: "10", imagePath: null, posts: postLines(CARD, [row("p1")], NOW) } as never, null, null);
  assert.doesNotMatch(JSON.stringify(share), /posts|Approved|Story|Dec 23/);
});

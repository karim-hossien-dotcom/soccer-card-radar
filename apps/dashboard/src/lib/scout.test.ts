import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  loadScout, topRookies, clubMarkers, findPlayer, allPlayers, markerOf, safeUrl, ebayUrl, flyFrame, dragView, facing,
  fmtCount, fmtRating, fmtDay, fmtGoalsAssists, cardLine, CITY_ZOOM, HOME_ZOOM, TOP_N, DASH,
} from "./scout.ts";

const P = (player: string, rating: number | null, extra: Record<string, unknown> = {}) => ({
  rank: 1, player, age: 19, club: `${player} FC`, city: "Testville", lat: 10, lng: 20,
  cards: [{ set: "Test Set", season: "2025-26", card_number: "7" }],
  stats: { apps: 4, starts: 3, goals: 1, assists: 0, rating },
  games: [], ebay: [], source_url: "https://example.com/x", ...extra,
});
const file = (players: unknown[], league = "Test League") => ({ updated: "2026-12-22", leagues: [{ league, country: "Testland", players }] });

test("AC3 ranking: season rating high to low, whatever order or rank the file has", () => {
  const d = loadScout(file([P("Low", 6.1, { rank: 1 }), P("High", 8.2, { rank: 3 }), P("Mid", 7.0, { rank: 2 })]));
  assert.deepEqual(d.leagues[0]!.players.map((p) => [p.rank, p.player]), [[1, "High"], [2, "Mid"], [3, "Low"]]);
});

test("AC3 ranking: no rating goes last; ties keep the file's rank, then the name", () => {
  const d = loadScout(file([P("NoRating", null, { rank: 1 }), P("TieB", 7.5, { rank: 2 }), P("TieA", 7.5, { rank: 2 }), P("TieFirst", 7.5, { rank: 1 }), P("Text", "7.9" as unknown as number)]));
  assert.deepEqual(d.leagues[0]!.players.map((p) => p.player), ["Text", "TieFirst", "TieA", "TieB", "NoRating"]);
  assert.equal(d.leagues[0]!.players.at(-1)!.stats.rating, null);
  assert.deepEqual(d.leagues[0]!.players.map((p) => p.rank), [1, 2, 3, 4, 5]);
});

test("AC3 top 5 per league, and every league in the file is listed", () => {
  const seven = [1, 2, 3, 4, 5, 6, 7].map((n) => P(`R${n}`, n));
  const d = loadScout({ leagues: [{ league: "A", country: "X", players: seven }, { league: "B", country: "Y", players: [P("Solo", null)] }, { league: "Empty", country: "Z", players: [] }] });
  assert.deepEqual(d.leagues.map((l) => l.league), ["A", "B", "Empty"]);
  assert.equal(TOP_N, 5);
  assert.deepEqual(topRookies(d.leagues[0]!).map((p) => p.player), ["R7", "R6", "R5", "R4", "R3"]);
  assert.deepEqual(topRookies(d.leagues[1]!).map((p) => p.player), ["Solo"]);
  assert.deepEqual(topRookies(d.leagues[2]!), []);
  assert.equal(d.leagues[0]!.players.length, 7); // nothing is dropped from the data, only from the list
});

test("a league listed twice in the file is one league, ranked together", () => {
  const d = loadScout({ leagues: [{ league: "A", country: "X", players: [P("One", 6)] }, { league: "a", country: "X", players: [P("Two", 8)] }] });
  assert.equal(d.leagues.length, 1);
  assert.deepEqual(d.leagues[0]!.players.map((p) => [p.rank, p.player]), [[1, "Two"], [2, "One"]]);
});

test("AC8 empty states: junk, empty and half-filled files load without throwing", () => {
  for (const raw of [undefined, null, 3, "x", [], {}, { leagues: null }, { leagues: "no" }, { leagues: [null, 1, {}, { league: "" }] }]) {
    assert.deepEqual(loadScout(raw), { updated: null, leagues: [] });
  }
  assert.deepEqual(loadScout({ updated: "yesterday", leagues: [{ league: "L" }] }), { updated: null, leagues: [{ league: "L", country: "", players: [] }] });
  const d = loadScout({ leagues: [{ league: "L", players: [null, {}, { player: "  " }, { player: "Bare" }] }] });
  assert.deepEqual(d.leagues[0]!.players, [{
    id: "l-bare", rank: 1, player: "Bare", age: null, league: "L", country: "", club: "", city: "", lat: null, lng: null,
    cards: [], stats: { apps: null, starts: null, goals: null, assists: null, rating: null }, games: [], ebay: [], sourceUrl: null,
  }]);
});

test("AC8 missing fields: null rating, empty games, bad numbers and bad coordinates become null, not zero", () => {
  const d = loadScout(file([P("Odd", null, {
    age: "n/a", lat: 123, lng: 20, stats: { apps: "12", starts: -1, goals: null, assists: NaN, rating: "" },
    games: [null, {}, { date: "2026-12-01", opponent: "Them", score: "1-0", rating: null, minutes: null, goals: null, assists: null }, { date: "2026-12-08", opponent: "Later" }],
    cards: [null, {}, { set: "Only Set" }],
  })]));
  const p = d.leagues[0]!.players[0]!;
  assert.equal(p.age, null);
  assert.deepEqual([p.lat, p.lng], [null, null]); // latitude 123 is not a place: no marker, no half-coordinate
  assert.deepEqual(p.stats, { apps: 12, starts: null, goals: null, assists: null, rating: null });
  assert.deepEqual(p.games.map((g) => g.date), ["2026-12-08", "2026-12-01"]); // newest first, junk rows dropped
  assert.deepEqual(p.games[0], { date: "2026-12-08", opponent: "Later", score: "", rating: null, minutes: null, goals: null, assists: null, highlightUrl: null });
  assert.deepEqual(p.cards, [{ set: "Only Set", season: "", cardNumber: "" }]);
  assert.equal(clubMarkers(d).length, 0);
  assert.equal(markerOf(clubMarkers(d), p.id), null);
});

test("AC7 no prices: only the documented fields survive, so a price in the file cannot reach the page", () => {
  const d = loadScout(file([P("Tagged", 7, {
    price: 120, value: "$95", max_bid: 80,
    cards: [{ set: "S", season: "2025-26", card_number: "1", price: 40, psa10: 300 }],
    games: [{ date: "2026-12-01", opponent: "Them", score: "1-0", fee: 5 }],
    ebay: [{ label: "Numbered parallels", url: "https://www.ebay.com/sch/i.html?_nkw=x", price: 9.99 }],
  })]));
  const text = JSON.stringify(d);
  for (const banned of ["price", "value", "max_bid", "psa10", "fee", "120", "$95", "9.99", "300"]) assert.ok(!text.includes(banned), banned);
});

test("AC10 links: http(s) only; eBay buttons only for eBay hosts", () => {
  assert.equal(safeUrl("https://example.com/a?b=1"), "https://example.com/a?b=1");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "/relative", "not a url", "", null, 5, "ftp://example.com/x"]) assert.equal(safeUrl(bad), null);
  for (const good of ["https://www.ebay.com/sch/i.html?_nkw=x", "https://ebay.co.uk/itm/1", "https://www.ebay.de/sch/x", "https://ebay.us/abc"]) assert.equal(ebayUrl(good), good);
  for (const bad of ["https://ebay.com.evil.example/sch", "https://notebay.com/x", "https://example.com/ebay.com", "javascript:ebay.com"]) assert.equal(ebayUrl(bad), null);
  const d = loadScout(file([P("Links", 7, {
    source_url: "javascript:alert(1)",
    games: [{ date: "2026-12-01", opponent: "A", highlight_url: "javascript:alert(1)" }, { date: "2026-12-02", opponent: "B", highlight_url: "https://example.com/v" }],
    ebay: [{ label: "", url: "https://www.ebay.com/sch/1" }, { label: "Bad", url: "https://example.com/phish" }, { label: "No url" }, null],
  })]));
  const p = d.leagues[0]!.players[0]!;
  assert.equal(p.sourceUrl, null);
  assert.deepEqual(p.games.map((g) => g.highlightUrl), ["https://example.com/v", null]);
  assert.deepEqual(p.ebay, [{ label: "eBay", url: "https://www.ebay.com/sch/1" }]);
});

test("AC4 markers: one per club city with a rookie; clubs in the same city share it, best rookie first", () => {
  const d = loadScout({ leagues: [
    { league: "A", country: "X", players: [P("Milan One", 6.5, { club: "Red FC", city: "Milan", lat: 45.4642, lng: 9.19 }), P("Rome", 7, { club: "Rome FC", city: "Rome", lat: 41.9, lng: 12.5 })] },
    { league: "B", country: "X", players: [P("Milan Two", 8, { club: "Blue FC", city: "Milan", lat: 45.478, lng: 9.124 }), P("Milan Three", null, { club: "Red FC", city: "Milan", lat: 45.4642, lng: 9.19 }), P("Nowhere", 9, { lat: null, lng: null })] },
  ] });
  const ms = clubMarkers(d);
  assert.equal(ms.length, 2);
  const milan = ms.find((m) => m.city === "Milan")!;
  assert.deepEqual(milan.clubs, ["Blue FC", "Red FC"]);
  assert.deepEqual(milan.playerIds.map((id) => findPlayer(d, id)!.player), ["Milan Two", "Milan One", "Milan Three"]);
  assert.equal(markerOf(ms, milan.playerIds[1]!), milan);
  assert.equal(markerOf(ms, null), null);
  assert.equal(new Set(ms.map((m) => m.id)).size, 2);
  assert.equal(allPlayers(d).length, 5);
  assert.equal(findPlayer(d, "nope"), null);
  assert.equal(findPlayer(d, null), null);
  assert.equal(new Set(allPlayers(d).map((p) => p.id)).size, 5);
});

test("ids stay unique when the same name appears twice", () => {
  const d = loadScout(file([P("Twin", 7), P("Twin", 6)]));
  assert.deepEqual(d.leagues[0]!.players.map((p) => p.id), ["test-league-twin-twin-fc", "test-league-twin-twin-fc-2"]);
});

test("AC5 fly-to: starts where it is, lands exactly on the city, goes the short way round", () => {
  const from = { lng: 170, lat: 10, zoom: HOME_ZOOM }, to = { lng: -170, lat: 40, zoom: CITY_ZOOM };
  assert.deepEqual(flyFrame(from, to, 0), from);
  assert.deepEqual(flyFrame(from, to, 1), to);
  assert.deepEqual(flyFrame(from, to, 5), to);
  const mid = flyFrame(from, to, 0.5);
  assert.ok(Math.abs(Math.abs(mid.lng) - 180) < 1e-9, `crosses the date line, not the whole globe (${mid.lng})`);
  assert.equal(mid.lat, 25);
  for (let t = 0; t <= 1; t += 0.05) { const f = flyFrame(from, to, t); assert.ok(f.zoom >= HOME_ZOOM && f.zoom <= CITY_ZOOM && f.lng >= -180 && f.lng <= 180); }
  // city to a far city: pulls back mid-flight, then zooms in again
  const hop = flyFrame({ lng: 0, lat: 50, zoom: CITY_ZOOM }, { lng: 120, lat: 30, zoom: CITY_ZOOM }, 0.5);
  assert.ok(hop.zoom < CITY_ZOOM && hop.zoom >= HOME_ZOOM);
});

test("AC4 spin: dragging turns the globe with the finger and never flips over the pole", () => {
  const v = dragView({ lng: 0, lat: 0, zoom: 1 }, 100, 0, 200);
  assert.ok(v.lng < 0 && v.lat === 0); // drag right: the surface follows, so the centre moves west
  assert.equal(dragView({ lng: 0, lat: 80, zoom: 1 }, 0, 5000, 200).lat, 90);
  assert.equal(dragView({ lng: 0, lat: -80, zoom: 1 }, 0, -5000, 200).lat, -90);
  const far = dragView({ lng: 170, lat: 0, zoom: 1 }, -200, 0, 100);
  assert.ok(far.lng >= -180 && far.lng <= 180);
  assert.equal(facing({ lng: 7, lat: 51, zoom: 1 }, 51.5, 7.5), true);
  assert.equal(facing({ lng: 7, lat: 51, zoom: 1 }, -51, -173), false);
});

test("display text: a missing value is a dash, never a zero or a price", () => {
  assert.deepEqual([fmtCount(null), fmtCount(0), fmtCount(14)], [DASH, "0", "14"]);
  assert.deepEqual([fmtRating(null), fmtRating(7.31), fmtRating(7.4), fmtRating(7), fmtRating(0)], [DASH, "7.31", "7.4", "7.0", "0.0"]);
  assert.deepEqual([fmtDay("2026-12-13"), fmtDay("2026-01-05"), fmtDay("soon"), fmtDay(""), fmtDay(null), fmtDay("2026-13-01")], ["Dec 13, 2026", "Jan 5, 2026", "soon", DASH, DASH, "2026-13-01"]);
  assert.deepEqual([fmtGoalsAssists(1, 0), fmtGoalsAssists(null, 2), fmtGoalsAssists(null, null)], ["1 G, 0 A", "2 A", DASH]);
  assert.equal(cardLine({ set: "Topps Chrome", season: "2025-26", cardNumber: "#101" }), "2025-26 Topps Chrome #101");
  assert.equal(cardLine({ set: "Topps Chrome", season: "", cardNumber: "" }), "Topps Chrome");
});

test("the shipped scout.json is the sample: two fake players, loads clean, no price field", () => {
  const raw = JSON.parse(readFileSync(new URL("../data/scout.json", import.meta.url), "utf8"));
  const d = loadScout(raw);
  const players = allPlayers(d);
  assert.ok(d.updated);
  assert.ok(d.leagues.length >= 1 && players.length >= 1);
  assert.ok(!/"(price|value|cost|max_bid|bid)"/i.test(JSON.stringify(raw)), "scout.json carries no price fields");
  for (const p of players) assert.ok(p.rank >= 1 && p.player);
  for (const p of players) assert.ok(markerOf(clubMarkers(d), p.id), `${p.player} has a marker`);
});

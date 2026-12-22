import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  loadScout, topRookies, clubMarkers, findPlayer, allPlayers, markerOf, safeUrl, ebayUrl, flyFrame, dragView, dragIntent, facing,
  classTop, leagueGroups, shownPlayers, loadMarket, marketLine, marketRead, fmtUsd, CLASSES, CLASS_FILTERS, FILTER_LABEL, CLASS_TAG, READ_LABEL, READ_SHORT, NO_MARKET, MARKET_NOTE,
  fmtCount, fmtRating, fmtDay, fmtGoalsAssists, cardLine, isIsoDay, EBAY_HOSTS, CITY_ZOOM, HOME_ZOOM, TOP_N, DASH,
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
    id: "l-bare", cls: "rookie", rank: 1, player: "Bare", age: null, league: "L", country: "", club: "", city: "", lat: null, lng: null,
    cards: [], stats: { apps: null, starts: null, goals: null, assists: null, rating: null }, games: [], ebay: [], market: null, sourceUrl: null,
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

test("SC2 prices: only market.gold50 survives; every other price-like field in the file is still dropped", () => {
  const d = loadScout(file([P("Tagged", 7, {
    price: 120, value: "$95", max_bid: 80,
    market: { gold50: 18, n: 6, asOf: "2026-12-22", read: "cheap", price: 77, psa10: 555, max_bid: 66, note: "$44" },
    cards: [{ set: "S", season: "2025-26", card_number: "1", price: 40, psa10: 300 }],
    games: [{ date: "2026-12-01", opponent: "Them", score: "1-0", fee: 5 }],
    ebay: [{ label: "Numbered parallels", url: "https://www.ebay.com/sch/i.html?_nkw=x", price: 9.99 }],
  })]));
  const p = d.leagues[0]!.players[0]!;
  assert.deepEqual(p.market, { gold50: 18, n: 6, asOf: "2026-12-22", read: "cheap" });
  const text = JSON.stringify(d);
  for (const banned of ["price", "value", "max_bid", "psa10", "fee", "note", "120", "$95", "9.99", "300", "77", "555", "66", "$44"]) assert.ok(!text.includes(banned), banned);
  // without a market nothing money-like is left at all
  const bare = JSON.stringify(loadScout(file([P("Plain", 7, { price: 120, value: "$95" })])));
  assert.ok(!/gold50":\s*\d|\$|price|value/.test(bare), bare);
});

test("SC2 class: missing or unknown is rookie; players are grouped by class and ranked inside it", () => {
  const d = loadScout(file([
    P("S-low", 6.0, { class: "second", rank: 1 }), P("R-low", 6.5, { class: "rookie" }), P("T-only", 9.9, { class: "third" }),
    P("S-high", 8.8, { class: "second", rank: 2 }), P("R-none", null, { class: "rookie" }), P("R-high", 7.0),          // no class key
    P("R-odd", 7.5, { class: "fourth" }), P("R-case", 7.2, { class: " Rookie " }), P("S-num", 7.0, { class: 2 }),     // junk class values
  ]));
  const l = d.leagues[0]!;
  assert.deepEqual(l.players.map((p) => [p.cls, p.rank, p.player]), [
    ["rookie", 1, "R-odd"], ["rookie", 2, "R-case"], ["rookie", 3, "R-high"], ["rookie", 4, "S-num"], ["rookie", 5, "R-low"], ["rookie", 6, "R-none"],
    ["second", 1, "S-high"], ["second", 2, "S-low"],
    ["third", 1, "T-only"],
  ]);
  assert.deepEqual(CLASSES, ["rookie", "second", "third"]);
  assert.deepEqual(CLASS_FILTERS, ["all", "rookie", "second", "third"]);
  assert.deepEqual(CLASS_FILTERS.map((f) => FILTER_LABEL[f]), ["All", "Rookies", "2nd year", "3rd year"]);
  assert.deepEqual(CLASSES.map((c) => CLASS_TAG[c]), ["Rookie card", "2nd-year card", "3rd-year card"]);
});

test("SC2 top 5 per class: a picked class is one group (empty = none yet); All is one group per class the league has", () => {
  const many = (cls: string, n: number) => Array.from({ length: n }, (_, i) => P(`${cls}${i + 1}`, 5 + i / 10, { class: cls }));
  const d = loadScout({ leagues: [
    { league: "Full", country: "X", players: [...many("third", 2), ...many("rookie", 7), ...many("second", 6)] },
    { league: "RookiesOnly", country: "Y", players: many("rookie", 3) },
    { league: "Empty", country: "Z", players: [] },
  ] });
  const [full, ro, empty] = d.leagues as [typeof d.leagues[0], typeof d.leagues[0], typeof d.leagues[0]];
  assert.deepEqual(classTop(full, "rookie").map((p) => [p.rank, p.player]), [[1, "rookie7"], [2, "rookie6"], [3, "rookie5"], [4, "rookie4"], [5, "rookie3"]]);
  assert.deepEqual(classTop(full, "second").map((p) => p.player), ["second6", "second5", "second4", "second3", "second2"]);
  assert.deepEqual(classTop(full, "third").map((p) => [p.rank, p.player]), [[1, "third2"], [2, "third1"]]);
  assert.deepEqual(leagueGroups(full, "all").map((g) => [g.cls, g.players.length]), [["rookie", 5], ["second", 5], ["third", 2]]);
  assert.deepEqual(leagueGroups(full, "second").map((g) => [g.cls, g.players.length]), [["second", 5]]);
  assert.deepEqual(leagueGroups(ro, "all").map((g) => [g.cls, g.players.length]), [["rookie", 3]]);
  assert.deepEqual(leagueGroups(ro, "third"), [{ cls: "third", players: [] }]);   // the page says "none yet"
  assert.deepEqual(leagueGroups(empty, "all"), []);
  assert.equal(full.players.length, 15);                                           // nothing is dropped from the data
  assert.equal(shownPlayers(d, "all").length, 12 + 3);
  assert.deepEqual([shownPlayers(d, "rookie").length, shownPlayers(d, "second").length, shownPlayers(d, "third").length], [8, 5, 2]);
  assert.ok(shownPlayers(d, "third").every((p) => p.cls === "third"));
});

test("SC2 globe: markers are the cities of the players the filter shows, nothing else", () => {
  const at = (player: string, cls: string, city: string, lat: number, lng: number) => P(player, 7, { class: cls, club: `${city} FC`, city, lat, lng });
  const d = loadScout(file([at("R1", "rookie", "Oslo", 59.91, 10.75), at("R2", "rookie", "Lima", -12.05, -77.04), at("S1", "second", "Oslo", 59.92, 10.76), at("T1", "third", "Perth", -31.95, 115.86)]));
  const cities = (f: "all" | "rookie" | "second" | "third") => clubMarkers(d, shownPlayers(d, f)).map((m) => `${m.city}:${m.playerIds.length}`).sort();
  assert.deepEqual(cities("all"), ["Lima:1", "Oslo:2", "Perth:1"]);
  assert.deepEqual(cities("rookie"), ["Lima:1", "Oslo:1"]);
  assert.deepEqual(cities("second"), ["Oslo:1"]);
  assert.deepEqual(cities("third"), ["Perth:1"]);
  assert.deepEqual(clubMarkers(d, []), []);
  assert.equal(clubMarkers(d).length, 3);                                           // no list given = every player, as in SC1
});

const UPDATED = "2026-12-22";
const OK = { gold50: 18, n: 6, asOf: "2026-12-22", read: "cheap" };
const NONE = (o: object = {}) => ({ gold50: null, n: 6, asOf: "2026-12-22", read: null, ...o });

test("SC2 market validation: gold50 above 0 up to 100000, read one of three; anything else in market is dropped", () => {
  assert.deepEqual(loadMarket(OK, UPDATED), OK);
  assert.deepEqual(loadMarket({ ...OK, gold50: 17.5, read: "in_line" }, UPDATED), { ...OK, gold50: 17.5, read: "in_line" });
  assert.deepEqual(loadMarket({ ...OK, gold50: 100000, read: "expensive" }, UPDATED), { ...OK, gold50: 100000, read: "expensive" });
  assert.deepEqual(loadMarket({ ...OK, gold50: 0.01 }, UPDATED), { ...OK, gold50: 0.01 });
  assert.deepEqual(loadMarket({ ...OK, read: null }, UPDATED), { ...OK, read: null });
  assert.deepEqual(loadMarket({ ...OK, price: 77, note: "$44" }, UPDATED), OK);
  for (const m of [undefined, null, 18, "18", [], [OK]]) assert.equal(loadMarket(m, UPDATED), null, JSON.stringify(m));
  // a bad price is no price, and with no price there is no read (checker 4: zero is not a price)
  for (const gold50 of [0, -0, -1, -0.01, 100000.01, 1e9, NaN, Infinity, "18", "$18", null, undefined, true, {}]) assert.deepEqual(loadMarket({ ...OK, gold50 }, UPDATED), NONE(), String(gold50));
  for (const read of ["CHEAP", "bargain", "in line", "", 1, undefined]) assert.equal(loadMarket({ ...OK, read }, UPDATED)!.read, null, String(read));
  assert.deepEqual(loadMarket({}, UPDATED), { gold50: null, n: 0, asOf: null, read: null });
});

test("SC2 market sales count (checker 3): n is a whole number from 1 to 10000, a number not text; otherwise no price", () => {
  for (const n of [1, 2, 69, 10000]) assert.deepEqual(loadMarket({ ...OK, n }, UPDATED), { ...OK, n }, String(n));
  for (const n of [0, -1, 2.5, 10001, 1e6, "6", "six", null, undefined, NaN, Infinity, true, [6]]) assert.deepEqual(loadMarket({ ...OK, n }, UPDATED), NONE({ n: 0 }), String(n));
});

test("SC2 market date (checker 1): no valid asOf = no price and no chip", () => {
  for (const asOf of ["2026-02-31", "22/12/2026", "Dec 22", "", null, undefined, 20261222]) {
    const m = loadMarket({ ...OK, asOf }, UPDATED);
    assert.deepEqual(m, NONE({ asOf: null }), String(asOf));
    assert.equal(marketLine(m), NO_MARKET);
    assert.equal(marketRead(m), null);
  }
  const { asOf: _gone, ...noKey } = OK;
  assert.deepEqual(loadMarket(noKey, UPDATED), NONE({ asOf: null }));
});

test("SC2 market date (checker 1): asOf after the file's updated day = no price", () => {
  for (const asOf of ["2026-12-23", "2027-01-01", "2030-06-30"]) { const m = loadMarket({ ...OK, asOf }, UPDATED); assert.deepEqual(m, NONE({ asOf }), asOf); assert.equal(marketLine(m), NO_MARKET); assert.equal(marketRead(m), null); }
  assert.deepEqual(loadMarket({ ...OK, asOf: "2026-12-22" }, UPDATED), OK);                     // the same day is fine
});

test("SC2 market date (checker 1): asOf more than 14 days before updated = no price; 14 days is still shown", () => {
  for (const asOf of ["2026-12-21", "2026-12-15", "2026-12-08"]) assert.deepEqual(loadMarket({ ...OK, asOf }, UPDATED), { ...OK, asOf }, asOf);   // 1, 7, 14 days
  for (const asOf of ["2026-12-07", "2026-11-22", "2025-12-22"]) { const m = loadMarket({ ...OK, asOf }, UPDATED); assert.deepEqual(m, NONE({ asOf }), asOf); assert.equal(marketLine(m), NO_MARKET); }
  assert.deepEqual(loadMarket({ ...OK, asOf: "2026-12-25" }, "2027-01-08"), { ...OK, asOf: "2026-12-25" });   // 14 days across the year end
  assert.deepEqual(loadMarket({ ...OK, asOf: "2026-12-24" }, "2027-01-08"), NONE({ asOf: "2026-12-24" }));   // 15
  assert.deepEqual(loadMarket({ ...OK, asOf: "2024-02-15" }, "2024-02-29"), { ...OK, asOf: "2024-02-15" });   // leap day
  // a file with no valid updated day cannot show how fresh the price is: no price
  for (const updated of [null, "", "yesterday", "2026-02-31"]) assert.deepEqual(loadMarket(OK, updated), NONE(), String(updated));
});

test("SC2 market on a player: the file's updated day is the yardstick; missing or junk market is null", () => {
  const players = [P("Fresh", 7, { market: OK }), P("Without", 6), P("Junk", 5, { market: "cheap" }), P("Stale", 4, { market: { ...OK, asOf: "2026-12-01" } }), P("Future", 3, { market: { ...OK, asOf: "2026-12-30" } })];
  const by = (updated: unknown) => Object.fromEntries(loadScout({ updated, leagues: [{ league: "L", country: "X", players }] }).leagues[0]!.players.map((p) => [p.player, p.market]));
  assert.deepEqual(by("2026-12-22"), { Fresh: OK, Without: null, Junk: null, Stale: NONE({ asOf: "2026-12-01" }), Future: NONE({ asOf: "2026-12-30" }) });
  assert.deepEqual(by("2026-12-30").Future, { ...OK, asOf: "2026-12-30" });
  assert.deepEqual(by("2026-12-30").Fresh, OK);                       // 8 days old
  assert.deepEqual(by("2027-01-06").Fresh, NONE());                   // 15 days old
  assert.deepEqual(by(undefined).Fresh, NONE());                      // undated file
});

test("SC2 market text: the line says all sets and prints the year; the chips; the note; no market", () => {
  const m = (o: object, updated = UPDATED) => loadMarket({ ...OK, ...o }, updated);
  assert.equal(marketLine(m({})), "Gold /50 sold median, all sets: $18 (6 sales, 90 days to Dec 22, 2026)");
  assert.equal(marketLine(m({ gold50: 17.5, n: 1, asOf: "2026-01-05" }, "2026-01-05")), "Gold /50 sold median, all sets: $17.50 (1 sale, 90 days to Jan 5, 2026)");
  assert.equal(marketLine(m({ gold50: 1250, asOf: "2026-12-30" }, "2027-01-02")), "Gold /50 sold median, all sets: $1,250 (6 sales, 90 days to Dec 30, 2026)");
  for (const none of [null, m({ gold50: null }), m({ n: 0 }), m({ asOf: "soon" }), m({}, "2025-01-01"), loadMarket({}, UPDATED), { gold50: 18, n: 6, asOf: null, read: "cheap" as const }]) assert.equal(marketLine(none), NO_MARKET);
  for (const none of [null, m({ gold50: null }), m({ n: 0 }), m({ asOf: "soon" })]) assert.equal(marketRead(none), null);
  assert.equal(NO_MARKET, "No gold /50 sales found");
  assert.equal(MARKET_NOTE, "A rough market read across his gold /50 cards, not a value for one card.");
  assert.deepEqual([marketRead(m({})), marketRead(m({ read: "in_line" })), marketRead(m({ read: "expensive" })), marketRead(m({ read: null }))], ["cheap", "in_line", "expensive", null]);
  assert.deepEqual(READ_LABEL, { cheap: "Cheap for his output", in_line: "Priced in", expensive: "Expensive for his output" });
  assert.deepEqual(READ_SHORT, { cheap: "Cheap", in_line: "Priced in", expensive: "Expensive" });
  assert.deepEqual([0.5, 18, 18.004, 999.99, 1000, 100000].map(fmtUsd), ["$0.50", "$18", "$18", "$999.99", "$1,000", "$100,000"]);
});

test("AC10 links: https only, no credentials", () => {
  assert.equal(safeUrl("https://example.com/a?b=1"), "https://example.com/a?b=1");
  assert.equal(safeUrl("  https://example.com:8443/v  "), "https://example.com:8443/v");
  for (const bad of ["http://example.com/a", "javascript:alert(1)", "data:text/html,x", "/relative", "not a url", "", null, 5, "ftp://example.com/x",
    "https://user:pw@example.com/a", "https://user@example.com/a"]) assert.equal(safeUrl(bad), null, String(bad));
});

test("AC10 eBay buttons: an explicit list of eBay's own sites, https, no credentials, no port, no rover", () => {
  assert.deepEqual([...EBAY_HOSTS].sort(), ["ebay.ca", "ebay.co.uk", "ebay.com", "ebay.com.au", "ebay.de", "ebay.es", "ebay.fr", "ebay.it",
    "www.ebay.ca", "www.ebay.co.uk", "www.ebay.com", "www.ebay.com.au", "www.ebay.de", "www.ebay.es", "www.ebay.fr", "www.ebay.it"]);
  for (const h of EBAY_HOSTS) assert.equal(ebayUrl(`https://${h}/sch/i.html?_nkw=x`), `https://${h}/sch/i.html?_nkw=x`);
  assert.equal(ebayUrl("https://WWW.EBAY.COM/sch/1"), "https://www.ebay.com/sch/1");
  for (const bad of [
    "https://ebay.com.co/sch/1", "https://www.ebay.com.co/sch/1", "https://ebay.xyz/sch/1", "https://ebay.io/sch/1", "https://ebay.us/abc",
    "http://www.ebay.com/sch/1", "http://ebay.co.uk/itm/1",
    "https://user:pw@www.ebay.com/sch/1", "https://user@ebay.com/sch/1",
    "https://www.ebay.com:8443/sch/1", "https://ebay.com:444/sch/1",
    "https://rover.ebay.com/rover/1/x?mpre=https%3A%2F%2Fexample.com", "https://rover.ebay.co.uk/x",
    "https://ebay.com.evil.example/sch", "https://notebay.com/x", "https://example.com/ebay.com", "https://www.ebay.com.example.com/x",
    "https://m.ebay.com/x", "javascript:ebay.com", "", null,
  ]) assert.equal(ebayUrl(bad), null, String(bad));
});

test("AC10 the loader applies the link rules: bad highlight, source and eBay links are dropped, good ones kept", () => {
  const d = loadScout(file([P("Links", 7, {
    source_url: "http://example.com/plain-http",
    games: [
      { date: "2026-12-01", opponent: "A", highlight_url: "javascript:alert(1)" }, { date: "2026-12-02", opponent: "B", highlight_url: "https://example.com/v" },
      { date: "2026-12-03", opponent: "C", highlight_url: "http://example.com/v" }, { date: "2026-12-04", opponent: "D", highlight_url: "https://u:p@example.com/v" },
    ],
    ebay: [{ label: "", url: "https://www.ebay.com/sch/1" }, { label: "Bad", url: "https://example.com/phish" }, { label: "Rover", url: "https://rover.ebay.com/x" },
      { label: "Http", url: "http://www.ebay.com/sch/1" }, { label: "UK", url: "https://www.ebay.co.uk/sch/2" }, { label: "No url" }, null],
  })]));
  const p = d.leagues[0]!.players[0]!;
  assert.equal(p.sourceUrl, null);
  assert.deepEqual(p.games.map((g) => g.highlightUrl), [null, null, "https://example.com/v", null]);
  assert.deepEqual(p.ebay, [{ label: "eBay", url: "https://www.ebay.com/sch/1" }, { label: "UK", url: "https://www.ebay.co.uk/sch/2" }]);
});

test("ratings outside 0 to 10 are not ratings: null, and ranked with the unrated", () => {
  const d = loadScout(file([P("Eleven", 11), P("Negative", -1), P("Percent", 73), P("Ten", 10), P("Zero", 0), P("Fine", 7.2, {
    games: [{ date: "2026-12-01", opponent: "A", rating: 10.5 }, { date: "2026-12-02", opponent: "B", rating: 10 }, { date: "2026-12-03", opponent: "C", rating: -0.1 }, { date: "2026-12-04", opponent: "D", rating: 0 }],
  })]));
  const by = Object.fromEntries(d.leagues[0]!.players.map((p) => [p.player, p]));
  assert.deepEqual(["Eleven", "Negative", "Percent", "Ten", "Zero", "Fine"].map((n) => by[n]!.stats.rating), [null, null, null, 10, 0, 7.2]);
  assert.deepEqual(d.leagues[0]!.players.map((p) => p.player), ["Ten", "Fine", "Zero", "Eleven", "Negative", "Percent"]);
  assert.deepEqual(by.Fine!.games.map((g) => g.rating), [0, null, 10, null]);
});

test("game dates: real ISO days newest first; anything else is kept as written and goes last in file order", () => {
  assert.deepEqual(["2026-12-13", "2024-02-29", "2026-02-28"].map(isIsoDay), [true, true, true]);
  for (const bad of ["2026-02-31", "2026-02-29", "2100-02-29", "2026-04-31", "2026-13-01", "2026-00-10", "2026-01-00", "13/12/2026", "2026-1-5", "soon", "", null, 20261213]) assert.equal(isIsoDay(bad), false, String(bad));
  const d = loadScout(file([P("Dates", 7, { games: [
    { date: "13/12/2026", opponent: "Slash" }, { date: "2026-11-01", opponent: "Old" }, { date: "2026-02-31", opponent: "Feb31" },
    { date: "2026-12-20", opponent: "New" }, { date: "", opponent: "Blank" },
  ] })]));
  const g = d.leagues[0]!.players[0]!.games;
  assert.deepEqual(g.map((x) => x.opponent), ["New", "Old", "Slash", "Feb31", "Blank"]);
  assert.deepEqual(g.map((x) => fmtDay(x.date)), ["Dec 20, 2026", "Nov 1, 2026", "13/12/2026", "2026-02-31", DASH]);
  assert.equal(loadScout({ updated: "2026-02-31", leagues: [] }).updated, null);
});

test("markers: a rookie joins the nearest same-name marker within a metro area, not a namesake town further off", () => {
  const at = (player: string, r: number, city: string, lat: number, lng: number) => P(player, r, { club: `${player} FC`, city, lat, lng });
  const d = loadScout(file([
    at("West", 9, "Springfield", 40.0, -80.0), at("East", 8, "Springfield", 40.0, -79.8),   // 17 km apart: same city
    at("Between", 7, "springfield", 40.0, -79.85),                                           // nearer to East, but both in range
    at("Namesake", 6, "Springfield", 40.5, -80.0),                                           // 56 km north: another Springfield
    at("Stadium", 5, "Other Name", 40.501, -80.001),                                          // 140 m from Namesake: same dot
    at("Suburb", 4, "Elsewhere", 40.1, -80.0),                                                // 11 km from West, other name: own marker
  ]));
  const ms = clubMarkers(d);
  const who = ms.map((m) => m.playerIds.map((id) => findPlayer(d, id)!.player));
  assert.deepEqual(who, [["West", "East", "Between"], ["Namesake", "Stadium"], ["Suburb"]]);
  assert.equal(new Set(ms.map((m) => m.id)).size, 3);
  // nearest wins: two same-name markers both in range
  const d2 = loadScout(file([at("A", 9, "Twin", 10, 10), at("B", 8, "Twin", 10.4, 10), at("C", 7, "Twin", 10.3, 10)]));
  assert.deepEqual(clubMarkers(d2).map((m) => m.playerIds.length), [1, 2]); // A alone (B is 44 km off); C joins B (11 km), not A (33 km)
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

test("touch drags: a finger spins the globe only once it has moved mostly sideways; a vertical swipe never does", () => {
  assert.equal(dragIntent(0, 0, true), "wait");
  assert.equal(dragIntent(5, -7, true), "wait");        // under the slop: nothing moves yet
  assert.equal(dragIntent(2, 9, true), "scroll");       // the first few pixels of a page scroll
  assert.equal(dragIntent(0, -120, true), "scroll");
  assert.equal(dragIntent(20, 20, true), "scroll");     // a diagonal is not "mostly sideways"
  assert.equal(dragIntent(-12, 3, true), "spin");
  assert.equal(dragIntent(60, -30, true), "spin");
  for (const [dx, dy] of [[0, 0], [1, 40], [40, 1]]) assert.equal(dragIntent(dx!, dy!, false), "spin"); // mouse: at once, any direction
});

test("display text: a missing value is a dash, never a zero or a price", () => {
  assert.deepEqual([fmtCount(null), fmtCount(0), fmtCount(14)], [DASH, "0", "14"]);
  assert.deepEqual([fmtRating(null), fmtRating(7.31), fmtRating(7.4), fmtRating(7), fmtRating(0)], [DASH, "7.31", "7.4", "7.0", "0.0"]);
  assert.deepEqual([fmtDay("2026-12-13"), fmtDay("2026-01-05"), fmtDay("soon"), fmtDay(""), fmtDay(null), fmtDay("2026-13-01")], ["Dec 13, 2026", "Jan 5, 2026", "soon", DASH, DASH, "2026-13-01"]);
  assert.deepEqual([fmtDay("2026-02-31"), fmtDay("2024-02-29"), fmtDay("2026-02-29")], ["2026-02-31", "Feb 29, 2024", "2026-02-29"]);
  assert.deepEqual([fmtGoalsAssists(1, 0), fmtGoalsAssists(null, 2), fmtGoalsAssists(null, null)], ["1 G, 0 A", "2 A", DASH]);
  assert.equal(cardLine({ set: "Topps Chrome", season: "2025-26", cardNumber: "#101" }), "2025-26 Topps Chrome #101");
  assert.equal(cardLine({ set: "Topps Chrome", season: "", cardNumber: "" }), "Topps Chrome");
});

test("the shipped scout.json loads clean and carries no price field (whatever data it holds)", () => {
  const rawText = readFileSync(new URL("../data/scout.json", import.meta.url), "utf8");
  const d = loadScout(JSON.parse(rawText));
  assert.ok(d.updated, "updated is a real YYYY-MM-DD day");
  assert.ok(d.leagues.length >= 1 && allPlayers(d).length >= 1);
  assert.ok(!/"(price|value|cost|max_bid|bid)"/i.test(rawText), "scout.json carries no price fields");
  for (const p of allPlayers(d)) assert.ok(p.rank >= 1 && p.player);
  assert.ok(clubMarkers(d).length <= allPlayers(d).length); // real data may lack coordinates: no marker is fine
  // SC2: the weekly file may or may not carry class and market yet; either way every player has a class and a clean market
  for (const p of allPlayers(d)) { assert.ok(CLASSES.includes(p.cls)); assert.ok(p.market === null || p.market.gold50 === null || (p.market.gold50 > 0 && p.market.n >= 1 && p.market.asOf !== null && p.market.asOf <= d.updated!)); }
  for (const l of d.leagues) for (const c of CLASSES) assert.deepEqual(classTop(l, c, 99).map((p) => p.rank), classTop(l, c, 99).map((_, i) => i + 1));
});

test("markers: every rookie with coordinates has exactly one marker; one without has none", () => {
  const d = loadScout(file([P("Placed", 7), P("Also Placed", 6, { lat: -33.9, lng: 151.2, city: "Farville" }), P("Unplaced", 8, { lat: null, lng: null })]));
  const ms = clubMarkers(d);
  const by = Object.fromEntries(allPlayers(d).map((p) => [p.player, p.id]));
  assert.equal(ms.length, 2);
  for (const n of ["Placed", "Also Placed"]) assert.equal(ms.filter((m) => m.playerIds.includes(by[n]!)).length, 1, n);
  assert.equal(markerOf(ms, by.Unplaced!), null);
});

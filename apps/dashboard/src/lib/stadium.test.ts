import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  loadStadiums, stadiumFor, kmBetween, flightIn, flightOut, diveFrame, nextPress, runFlight, showsClub, showsStadium, chooseEngine, globeZoom, stadiumOutline,
  STADIUM_MAX_KM, CITY_MS, STADIUM_MS, HOME_MS, MAP_CITY_ZOOM, MAP_STADIUM_ZOOM, MAP_STADIUM_PITCH, MAP_WAIT_MS,
  type Camera, type FlightPhase, type TilePolygon,
} from "./stadium.ts";
import { scoutMapStyle, ATTRIBUTION_TEXT, ATTRIBUTION_HTML, TILE_HOST, C } from "./scout-map-style.ts";
import { loadScout, allPlayers } from "./scout.ts";

const json = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
const PARIS = { lat: 48.8566, lng: 2.3522 }, PARC = { lat: 48.84136, lng: 2.25307 };

/* ---- stadiums.json ---- */
test("loadStadiums keeps only whole rows: name, real lat/lng, https source; a colours field is ignored (no badge)", () => {
  const s = loadStadiums({
    Good: { stadium: " Parc ", lat: 48.8, lng: 2.2, colors: ["#004170", "#da291c"], source: "https://www.openstreetmap.org/way/1" },
    Plain: { stadium: "X", lat: 1, lng: 2, source: "https://example.org/x" },
    NoName: { stadium: "", lat: 1, lng: 2, source: "https://example.org/x" },
    BadLat: { stadium: "X", lat: 91, lng: 2, source: "https://example.org/x" },
    TextLat: { stadium: "X", lat: "48.8", lng: 2, source: "https://example.org/x" },
    HttpSource: { stadium: "X", lat: 1, lng: 2, source: "http://example.org/x" },
    NoSource: { stadium: "X", lat: 1, lng: 2 },
    NotARow: "Parc des Princes",
  });
  assert.deepEqual(Object.keys(s), ["Good", "Plain"]);
  assert.deepEqual(s.Good, { stadium: "Parc", lat: 48.8, lng: 2.2, source: "https://www.openstreetmap.org/way/1" });
  for (const junk of [null, undefined, 7, "x", [], [{ stadium: "X" }]]) assert.deepEqual(loadStadiums(junk), {});
});

test("stadiumFor is an exact club-name lookup: no fuzzy match, no inherited keys", () => {
  const s = loadStadiums({ "Paris Saint-Germain": { stadium: "Parc des Princes", ...PARC, source: "https://www.openstreetmap.org/way/53559935" } });
  assert.equal(stadiumFor(s, "Paris Saint-Germain")?.stadium, "Parc des Princes");
  for (const miss of ["PSG", "paris saint-germain", "Paris Saint-Germain ", "", null, undefined, "constructor", "toString", "__proto__"]) assert.equal(stadiumFor(s, miss), null, String(miss));
});

test("the shipped stadiums.json: every row is valid, keyed by a club in scout.json, and within 60 km of that club's city", () => {
  const raw = json("stadiums.json") as Record<string, unknown>;
  const rows = loadStadiums(raw);
  assert.deepEqual(Object.keys(rows).sort(), Object.keys(raw).sort(), "no row in the file is dropped by the loader");
  const players = allPlayers(loadScout(json("scout.json")));
  const clubs = [...new Set(players.map((p) => p.club).filter(Boolean))].sort();
  for (const [club, r] of Object.entries(rows)) {
    const at = players.filter((p) => p.club === club && p.lat !== null && p.lng !== null);
    assert.ok(at.length > 0, `${club}: a stadium row for a club scout.json does not list (spelling?)`);
    assert.ok(r.lat >= -90 && r.lat <= 90 && r.lng >= -180 && r.lng <= 180, `${club}: lat/lng in range`);
    for (const p of at) {
      const km = kmBetween(r.lat, r.lng, p.lat!, p.lng!);
      assert.ok(km <= STADIUM_MAX_KM, `${club}: ${r.stadium} is ${km.toFixed(0)} km from ${p.city}`);
    }
    assert.match(r.source, /^https:\/\/(www\.openstreetmap\.org|[a-z]+\.wikipedia\.org|www\.wikidata\.org)\//, `${club}: source is OpenStreetMap, Wikipedia or Wikidata`);
  }
  const missing = clubs.filter((c) => !stadiumFor(rows, c));
  // Not a failure: a club with no row flies to its city. The list is printed so the weekly job can fill it.
  console.log(`stadium rows: ${Object.keys(rows).length} of ${clubs.length} clubs; missing: ${missing.length ? missing.join(", ") : "none"}`);
  assert.ok(!/"(price|value|cost|max_bid|bid)"/i.test(JSON.stringify(raw)), "stadiums.json carries no price fields");
});

test("kmBetween: Paris centre to the Parc des Princes is about 7 km", () => {
  const km = kmBetween(PARIS.lat, PARIS.lng, PARC.lat, PARC.lng);
  assert.ok(km > 6.5 && km < 8, String(km));
  assert.equal(kmBetween(1, 2, 1, 2), 0);
});

/* ---- flight plan ---- */
test("flightIn with a stadium: ONE move, no stop and no badge hold, from the globe to the stadium at street level with a slight pitch", () => {
  const p = flightIn({ city: PARIS, stadium: PARC, reduced: false });
  assert.deepEqual(p.steps.map((s) => s.kind), ["stadium"]);
  assert.equal(p.end, "stadium");
  const stadium = p.steps[0]!;
  assert.deepEqual([stadium.to.lng, stadium.to.lat], [PARC.lng, PARC.lat]);
  assert.ok(stadium.to.zoom >= 15.5 && stadium.to.zoom <= 16.5 && stadium.to.zoom === MAP_STADIUM_ZOOM);
  assert.ok(stadium.to.pitch > 0 && stadium.to.pitch <= 50 && stadium.to.pitch === MAP_STADIUM_PITCH);
  assert.ok(stadium.ms === STADIUM_MS && stadium.ms >= 5000 && stadium.ms <= 7000);
});

test("flightIn without a stadium row: one move to the city (about 2.5 s), ending over the city as before", () => {
  const p = flightIn({ city: PARIS, stadium: null, reduced: false });
  assert.deepEqual(p.steps, [{ kind: "city", ms: CITY_MS, to: { lng: PARIS.lng, lat: PARIS.lat, zoom: MAP_CITY_ZOOM, pitch: 0, bearing: 0 } }]);
  assert.ok(CITY_MS >= 2000 && CITY_MS <= 3000);
  assert.equal(p.end, "city");
});

test("reduced motion: one jump (0 ms) straight to the end state", () => {
  const withRow = flightIn({ city: PARIS, stadium: PARC, reduced: true });
  assert.deepEqual(withRow.steps, [{ ...flightIn({ city: PARIS, stadium: PARC, reduced: false }).steps[0]!, ms: 0 }]);
  assert.equal(withRow.end, "stadium");
  const noRow = flightIn({ city: PARIS, stadium: null, reduced: true });
  assert.deepEqual(noRow.steps, [{ kind: "city", ms: 0, to: { lng: PARIS.lng, lat: PARIS.lat, zoom: MAP_CITY_ZOOM, pitch: 0, bearing: 0 } }]);
  assert.equal(noRow.end, "city");
  assert.equal(flightOut({ lat: 25, lng: 2, zoom: 1.5 }, true).steps[0]!.ms, 0);
});

test("diveFrame: one continuous move: starts at rest, ends on the target, zoom never goes back, turn and zoom overlap, tilt comes last", () => {
  const from: Camera = { lng: 2, lat: 25, zoom: 1.5, pitch: 0, bearing: 0 };
  const to = flightIn({ city: PARIS, stadium: PARC, reduced: false }).steps[0]!.to;
  assert.deepEqual(diveFrame(from, to, 0), from);
  assert.deepEqual(diveFrame(from, to, 1), to);
  assert.deepEqual(diveFrame(from, to, 7), to, "past the end stays on the target");
  let last = from, moved = 0;
  for (let i = 1; i <= 100; i++) {
    const c = diveFrame(from, to, i / 100);
    assert.ok(c.zoom >= last.zoom && c.pitch >= last.pitch, `no step back at ${i}%`);
    if (c.zoom !== last.zoom || c.lat !== last.lat) moved++;
    last = c;
  }
  assert.equal(moved, 100, "the camera moves in every step: no hold anywhere");
  const mid = diveFrame(from, to, 0.45);
  assert.ok(mid.zoom > from.zoom && mid.lat < to.lat && mid.pitch === 0, "at 45% it is still turning, already zooming, not yet tilted");
  assert.ok(Math.abs(diveFrame(from, to, 0.55).lat - to.lat) < 1e-9 && diveFrame(from, to, 0.55).zoom < 8, "over the place before the close zoom levels");
  const wrap = diveFrame({ ...from, lng: 170 }, { ...to, lng: -170 }, 0.275);
  assert.ok(wrap.lng > 170 && wrap.lng < 190, "longitude takes the short way across the date line");
});

test("flightOut: one move back to the flat, north-up globe", () => {
  const p = flightOut({ lat: 25, lng: 2, zoom: 1.5 }, false);
  assert.deepEqual(p, { end: "home", steps: [{ kind: "home", ms: HOME_MS, to: { lng: 2, lat: 25, zoom: 1.5, pitch: 0, bearing: 0 } }] });
});

test("nextPress: the open player pressed again flies out, then in again; anyone else flies in", () => {
  assert.equal(nextPress("a", null, false), "in");
  assert.equal(nextPress("a", "a", true), "out");
  assert.equal(nextPress("a", "a", false), "in", "after flying out (or Whole globe) the same press flies back in");
  assert.equal(nextPress("b", "a", true), "in");
});

/* ---- the runner, on a fake camera (the map mocked) ---- */
function fakeCamera() {
  const log: string[] = [];
  return { log, camera: { move: async (to: Camera, ms: number) => { log.push(`move z${to.zoom} p${to.pitch} ${ms}ms`); } } };
}

test("runFlight plays the one move, announcing its phase and then the landing", async () => {
  const { log, camera } = fakeCamera();
  const phases: FlightPhase[] = [];
  const done = await runFlight(flightIn({ city: PARIS, stadium: PARC, reduced: false }), camera, (p) => { phases.push(p); log.push(`phase ${p}`); });
  assert.equal(done, true);
  assert.deepEqual(phases, ["stadium", "landed-stadium"]);
  assert.deepEqual(log, ["phase stadium", `move z${MAP_STADIUM_ZOOM} p${MAP_STADIUM_PITCH} ${STADIUM_MS}ms`, "phase landed-stadium"]);
});

test("runFlight: no stadium lands over the city; flying out lands at rest; reduced motion is one jump then the landing", async () => {
  const run = async (plan: ReturnType<typeof flightIn>) => { const { log, camera } = fakeCamera(); const ph: FlightPhase[] = []; await runFlight(plan, camera, (p) => ph.push(p)); return { ph, log }; };
  assert.deepEqual((await run(flightIn({ city: PARIS, stadium: null, reduced: false }))).ph, ["city", "landed-city"]);
  assert.deepEqual((await run(flightOut({ lat: 25, lng: 2, zoom: 1.5 }, false))).ph, ["home", "rest"]);
  const calm = await run(flightIn({ city: PARIS, stadium: PARC, reduced: true }));
  assert.deepEqual(calm.ph, ["stadium", "landed-stadium"]);
  assert.deepEqual(calm.log, [`move z${MAP_STADIUM_ZOOM} p${MAP_STADIUM_PITCH} 0ms`], "no travel time");
});

test("runFlight stops at once when a newer flight (or the user's drag) cancels it, and never announces a landing", async () => {
  const { log, camera } = fakeCamera();
  const phases: FlightPhase[] = [];
  let cancelled = false;
  const done = await runFlight(flightIn({ city: PARIS, stadium: PARC, reduced: false }), { move: async (to, ms) => { await camera.move(to, ms); cancelled = true; } }, (p) => phases.push(p), () => cancelled);
  assert.equal(done, false);
  assert.deepEqual(phases, ["stadium"]);
  assert.equal(log.length, 1);
  const none: FlightPhase[] = [];
  assert.equal(await runFlight(flightOut({ lat: 0, lng: 0, zoom: 1 }, false), camera, (p) => none.push(p), () => true), false);
  assert.deepEqual(none, []);
});

test("showsClub and showsStadium: the corner text from the start of a flight in, the stadium label at the landing; there is no badge phase", () => {
  const all: FlightPhase[] = ["rest", "city", "stadium", "landed-stadium", "landed-city", "home"];
  assert.deepEqual(all.map(showsClub), [false, true, true, true, true, false]);
  assert.deepEqual(all.map(showsStadium), [false, false, false, true, false, false]);
});

test("no club badge anywhere: the badge file is gone and the map code draws no shield or image", () => {
  assert.throws(() => readFileSync(new URL("../app/scout/club-badge.tsx", import.meta.url)));
  const src = readFileSync(new URL("../app/scout/stadium-map.tsx", import.meta.url), "utf8");
  assert.ok(!/badge|<svg|<img|shield/i.test(src));
  assert.match(src, /data-club-label/);
});

/* ---- map or globe ---- */
test("chooseEngine: the globe stays until the map has drawn; any failure before that, or a long wait, keeps the globe", () => {
  const f = { started: null, loaded: false, failed: false, waitedMs: 0 } as const;
  assert.equal(chooseEngine(f), "wait");
  assert.equal(chooseEngine({ ...f, started: true }), "wait");
  assert.equal(chooseEngine({ ...f, started: true, loaded: true }), "map");
  assert.equal(chooseEngine({ ...f, started: false }), "globe", "the map code did not arrive (offline)");
  assert.equal(chooseEngine({ ...f, started: true, failed: true }), "globe", "style or tiles refused, or no WebGL");
  assert.equal(chooseEngine({ ...f, started: true, waitedMs: MAP_WAIT_MS }), "globe", "too slow");
  assert.equal(chooseEngine({ ...f, started: true, waitedMs: MAP_WAIT_MS - 1 }), "wait");
  assert.equal(chooseEngine({ started: true, loaded: true, failed: true, waitedMs: MAP_WAIT_MS }), "map", "once shown, a later tile error does not flip the page back");
});

test("globeZoom grows with the box, shrinks towards the poles and is never negative", () => {
  assert.ok(globeZoom(600, 25) > globeZoom(358, 25));
  assert.ok(globeZoom(600, 0) > globeZoom(600, 50));
  assert.ok(globeZoom(600, 25) > 1 && globeZoom(600, 25) < 2.5);
  assert.ok(globeZoom(0, 89) >= 0);
});

/* ---- outline ---- */
const box = (lng: number, lat: number, w: number, h: number) => [[[lng - w, lat - h], [lng + w, lat - h], [lng + w, lat + h], [lng - w, lat + h], [lng - w, lat - h]]];
test("stadiumOutline: the stadium ground at the point, its pieces, and the bowl building around it; nothing else", () => {
  const { lng, lat } = PARC;
  const ground: TilePolygon = { layer: "landuse", geometry: { type: "Polygon", coordinates: box(lng, lat, 0.0015, 0.001) } };
  const piece: TilePolygon = { layer: "landuse", geometry: { type: "MultiPolygon", coordinates: [box(lng + 0.0025, lat, 0.0012, 0.0004)] } }; // next tile's part: a corner within reach
  const otherStadium: TilePolygon = { layer: "landuse", geometry: { type: "Polygon", coordinates: box(lng + 0.001, lat + 0.0025, 0.001, 0.001) } }; // the ground next door (Stade Jean-Bouin): nearest corner about 165 m off
  const bowl: TilePolygon = { layer: "building", geometry: { type: "Polygon", coordinates: [...box(lng, lat, 0.0014, 0.0009), ...box(lng, lat, 0.0006, 0.0004)] } }; // ring: the point is in the hole
  const house: TilePolygon = { layer: "building", geometry: { type: "Polygon", coordinates: box(lng + 0.002, lat + 0.002, 0.0002, 0.0002) } };
  const mall: TilePolygon = { layer: "building", geometry: { type: "Polygon", coordinates: box(lng, lat, 0.02, 0.02) } }; // holds the point but is far too big
  const line: TilePolygon = { layer: "landuse", geometry: { type: "LineString", coordinates: [[lng, lat], [lng + 1, lat]] } };
  const out = stadiumOutline([ground, ground, piece, otherStadium, bowl, house, mall, line], lng, lat);
  assert.equal(out.length, 3, "ground (once, though two tiles returned it), its piece, the bowl");
  assert.deepEqual(out[0], [box(lng, lat, 0.0015, 0.001)[0]]);
  assert.equal(out[2]!.length, 1, "the bowl's outer ring only");
  assert.deepEqual(stadiumOutline([otherStadium, house, mall, line], lng, lat), [], "no outline in the tiles = label only");
  assert.deepEqual(stadiumOutline([], lng, lat), []);
});

/* ---- map style ---- */
test("the map style: globe projection, OpenFreeMap vector tiles only, site colours, no raster, no sprite, no key", () => {
  const st = scoutMapStyle();
  assert.equal(st.projection.type, "globe");
  const text = JSON.stringify(st);
  const urls = text.match(/https:\/\/[^"]+/g) ?? [];
  assert.ok(urls.length >= 2 && urls.every((u) => new URL(u.replace(/\{[^}]+\}/g, "x")).host === TILE_HOST), urls.join(" "));
  assert.ok(!/key=|token|access_token|api_key/i.test(text), "no API key anywhere");
  assert.ok(!("sprite" in st), "no icons, so no sprite sheet");
  assert.ok(st.layers.every((l) => ["background", "fill", "line", "symbol"].includes(l.type)), "flat vector layers only: no raster, hillshade or 3D");
  assert.ok(Object.values(st.sources).every((s) => ["vector", "geojson"].includes((s as { type: string }).type)));
  assert.equal((st.layers[0]!.paint as Record<string, string>)["background-color"], "#F3E6C4");
  const palette = new Set<string>(Object.values(C));
  const used = text.match(/#[0-9A-Fa-f]{6}/g) ?? [];
  assert.ok(used.length > 10 && used.every((c) => palette.has(c)), "every colour is from the palette");
  assert.deepEqual([C.paper, C.panel, C.ink, C.red, C.muted], ["#F3E6C4", "#FFF8E6", "#16130F", "#B3261E", "#5B4B2A"]);
  assert.ok(!/C9A227/i.test(text), "gold is never a map or text colour");
  for (const l of st.layers.filter((x) => x.type === "symbol")) assert.ok([C.ink, C.muted].includes((l.paint as Record<string, string>)["text-color"] as never), `${l.id}: text is ink or muted`);
  assert.ok(st.layers.some((l) => l.id === "stadium-line" && (l.paint as Record<string, string>)["line-color"] === C.red), "the stadium outline is red");
  assert.ok(!/price|\$|bid|cost/i.test(text), "no price on the map");
});

test("attribution: exactly what OpenFreeMap asks for, with links to all three", () => {
  assert.equal(ATTRIBUTION_TEXT, "OpenFreeMap © OpenMapTiles Data from OpenStreetMap");
  assert.equal(ATTRIBUTION_HTML.replace(/<[^>]+>/g, "").replace(/&copy;/g, "©"), ATTRIBUTION_TEXT);
  for (const href of ["https://openfreemap.org", "https://www.openmaptiles.org/", "https://www.openstreetmap.org/copyright"]) assert.ok(ATTRIBUTION_HTML.includes(`href="${href}"`), href);
  assert.ok(!/<script|javascript:|onerror/i.test(ATTRIBUTION_HTML));
});

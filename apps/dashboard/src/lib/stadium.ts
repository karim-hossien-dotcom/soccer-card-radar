/** Scout "fly to the stadium" (R6): the pure half. Typed loader for src/data/stadiums.json, the club -> stadium lookup,
 * the flight plan (which camera moves, in which order, how long), the runner that plays a plan on any camera, the
 * choice between the street map and the old SVG globe, and the pick of the stadium outline from map-tile polygons.
 * No dependencies and no DOM, so node --test runs it directly. Nothing here knows a price. There is no club badge
 * (Karim, Dec 23 2026): the club and its stadium are shown as plain text only. */

export type StadiumRow = { stadium: string; lat: number; lng: number; source: string };
export type Stadiums = Record<string, StadiumRow>;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const real = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

/** Reads the raw file (anything at all) into clean rows. A row needs a stadium name, a real latitude and longitude and
 * an https source; anything less is dropped, so the page falls back to the city for that club. Never throws. */
export function loadStadiums(raw: unknown): Stadiums {
  const out: Stadiums = {};
  if (!isObj(raw)) return out;
  for (const [club, v] of Object.entries(raw)) {
    if (!isObj(v) || !club.trim()) continue;
    const stadium = typeof v.stadium === "string" ? v.stadium.trim() : "";
    const lat = real(v.lat, -90, 90), lng = real(v.lng, -180, 180);
    const source = typeof v.source === "string" && /^https:\/\/[^\s]+$/.test(v.source) ? v.source : "";
    if (!stadium || lat === null || lng === null || !source) continue;
    out[club] = { stadium, lat, lng, source };
  }
  return out;
}

/** The club's row, by the club name exactly as scout.json spells it. No fuzzy match: a near-miss is "no stadium". */
export const stadiumFor = (stadiums: Stadiums, club: string | null | undefined): StadiumRow | null => (club && Object.prototype.hasOwnProperty.call(stadiums, club) ? stadiums[club]! : null);

export function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** A stadium further than this from the club's city in scout.json is a wrong row, not a suburb. */
export const STADIUM_MAX_KM = 60;

/* ---- The flight ---- */
export const CITY_MS = 2500;      // a club with no stadium row: globe turn and descent to the city
export const STADIUM_MS = 6000;   // one continuous move: the globe turns to the country and keeps going down to the ground
export const HOME_MS = 2200;      // back out to the whole globe
export const MAP_CITY_ZOOM = 10.5;
export const MAP_STADIUM_ZOOM = 16;
export const MAP_STADIUM_PITCH = 40;
export const MAP_STADIUM_BEARING = -12;

export type Camera = { lng: number; lat: number; zoom: number; pitch: number; bearing: number };
/** One step of a flight. `ms` 0 = jump (no animation). */
export type FlightStep = { kind: "city" | "stadium" | "home"; to: Camera; ms: number };
/** What the stage shows once a plan has played out. */
export type FlightEnd = "stadium" | "city" | "home";
export type FlightPlan = { steps: FlightStep[]; end: FlightEnd };

export type FlightInput = {
  /** The club city from scout.json. */
  city: { lat: number; lng: number };
  /** The club's stadium row, or null: then the flight ends over the city, as before R6. */
  stadium: { lat: number; lng: number } | null;
  /** prefers-reduced-motion: no travel; one jump to the end state. */
  reduced: boolean;
};

const overCity = (c: { lat: number; lng: number }): Camera => ({ lng: c.lng, lat: c.lat, zoom: MAP_CITY_ZOOM, pitch: 0, bearing: 0 });
const overStadium = (s: { lat: number; lng: number }): Camera => ({ lng: s.lng, lat: s.lat, zoom: MAP_STADIUM_ZOOM, pitch: MAP_STADIUM_PITCH, bearing: MAP_STADIUM_BEARING });

/** Picking a player: ONE move with no stop on the way, from the globe straight down to the stadium (about 6 s), or
 * to the city (about 2.5 s) when the club has no row. Reduced motion: a single jump to the same end state. */
export function flightIn({ city, stadium, reduced }: FlightInput): FlightPlan {
  const end: FlightEnd = stadium ? "stadium" : "city";
  return { end, steps: [stadium ? { kind: "stadium", to: overStadium(stadium), ms: reduced ? 0 : STADIUM_MS } : { kind: "city", to: overCity(city), ms: reduced ? 0 : CITY_MS }] };
}

/** Where the camera is at `t` (0 to 1) of the one continuous move from the whole globe down to a ground. The three
 * motions overlap so the camera never stops on the way: the globe turns to the place over the first 55%, the zoom
 * starts at 30% (the place is nearly under the camera by then, so the tiles being fetched are the right ones) and runs
 * to the end, and the tilt comes in over the last 30%. Longitude takes the short way round. */
export function diveFrame(from: Camera, to: Camera, t: number): Camera {
  const k = (a: number, b: number) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
  const mix = (a: number, b: number, x: number) => a + (b - a) * x;
  const turn = k(0, 0.55), zoom = k(0.3, 1), tilt = k(0.7, 1);
  const dLng = ((((to.lng - from.lng) % 360) + 540) % 360) - 180;
  return { lng: turn >= 1 ? to.lng : from.lng + dLng * turn, lat: mix(from.lat, to.lat, turn), zoom: mix(from.zoom, to.zoom, zoom), pitch: mix(from.pitch, to.pitch, tilt), bearing: mix(from.bearing, to.bearing, tilt) };
}

/** A second press, or "Whole globe": back out to the globe at rest, flat and north-up. */
export function flightOut(home: { lat: number; lng: number; zoom: number }, reduced: boolean): FlightPlan {
  return { end: "home", steps: [{ kind: "home", to: { lng: home.lng, lat: home.lat, zoom: home.zoom, pitch: 0, bearing: 0 }, ms: reduced ? 0 : HOME_MS }] };
}

/** Pressing the player who is already open flies back out; pressing him again flies in again. */
export const nextPress = (pressedId: string, openId: string | null, away: boolean): "in" | "out" => (pressedId === openId && away ? "out" : "in");

/** What a plan is played on: the real map, or a fake in the tests. `move` resolves when the camera has arrived (or was
 * interrupted). */
export type FlightCamera = { move: (to: Camera, ms: number) => Promise<void> };
export type FlightPhase = FlightStep["kind"] | "landed-stadium" | "landed-city" | "rest";
const LANDED: Record<FlightEnd, FlightPhase> = { stadium: "landed-stadium", city: "landed-city", home: "rest" };

/** Plays the steps in order, announcing each phase as it starts and the landing at the end. `cancelled()` is asked
 * after every step: a newer flight or the user's own drag stops this one at once, and it never announces a landing.
 * Returns true when the plan played to its end. */
export async function runFlight(plan: FlightPlan, camera: FlightCamera, onPhase: (p: FlightPhase) => void, cancelled: () => boolean = () => false): Promise<boolean> {
  for (const step of plan.steps) {
    if (cancelled()) return false;
    onPhase(step.kind);
    await camera.move(step.to, step.ms);
  }
  if (cancelled()) return false;
  onPhase(LANDED[plan.end]);
  return true;
}

/** The plain text label in the map's corner (club name, and the stadium name when the club has a row): on screen from
 * the start of a flight in until the camera flies back out. Text only: no badge, no shield, no image. */
export const showsClub = (phase: FlightPhase): boolean => phase === "city" || phase === "stadium" || phase === "landed-stadium" || phase === "landed-city";
/** The stadium's name label on the map and its outline belong to the landing. */
export const showsStadium = (phase: FlightPhase): boolean => phase === "landed-stadium";

/* ---- Map or globe ---- */
/** How long the street map may take to show its first complete frame before the page keeps the SVG globe for good. */
export const MAP_WAIT_MS = 12000;
export type EngineFacts = {
  /** The map code arrived (dynamic import) and the browser gave it a WebGL canvas. false = it could not. */
  started: boolean | null;
  /** The map drew a complete first frame: style and the tiles in view are in. */
  loaded: boolean;
  /** The style, a tile or the map's worker failed before that first frame (offline, blocked). */
  failed: boolean;
  waitedMs: number;
};
/** "map": show the street map. "globe": keep the SVG globe and drop the map. "wait": globe on screen, map still
 * coming. Once the map has shown, a later tile error does not flip the page back (what is drawn stays drawn). */
export function chooseEngine(f: EngineFacts): "map" | "globe" | "wait" {
  if (f.loaded) return "map";
  if (f.started === false || f.failed || f.waitedMs >= MAP_WAIT_MS) return "globe";
  return "wait";
}

/** Zoom at which the whole globe fits a square of `px` pixels when centred on `lat` (MapLibre draws the globe at the
 * mercator scale of the centre latitude, so it grows towards the poles). */
export function globeZoom(px: number, lat: number): number {
  const z = Math.log2((1.1 * Math.max(120, px) * Math.PI * Math.cos((Math.max(-70, Math.min(70, lat)) * Math.PI) / 180)) / 512);
  return Math.max(0, Math.round(z * 100) / 100);
}

/* ---- The stadium outline, from the map's own tiles ---- */
type Ring = number[][];
export type TilePolygon = { layer: "landuse" | "building"; geometry: { type: string; coordinates: unknown } };
const ringsOf = (g: { type: string; coordinates: unknown }): Ring[][] =>
  g.type === "Polygon" ? [g.coordinates as Ring[]] : g.type === "MultiPolygon" ? (g.coordinates as Ring[][]) : [];
/** Stadium grounds (landuse) count when a corner is within this distance of the stadium point; a tile often carries the
 * ground in several pieces, and the point from the data file can sit just outside a piece. */
export const OUTLINE_NEAR_M = 110; // less than the gap to a neighbouring ground (Parc des Princes / Stade Jean-Bouin)
/** A building bigger than this across is not one stand: it is a mall or a merged block next door. */
export const OUTLINE_MAX_M = 700;

/** The polygons to highlight for a stadium at (lng, lat): every "stadium" ground piece that touches the point's
 * surroundings, plus any building whose box holds the point (a bowl is a ring, so the point sits in its hole).
 * Returns their outer rings as polygons; none found = empty, and the page shows the name label alone. */
export function stadiumOutline(features: TilePolygon[], lng: number, lat: number): Ring[][] {
  const mPerLat = 111320, mPerLng = 111320 * Math.cos((lat * Math.PI) / 180);
  const out: Ring[][] = [];
  const seen = new Set<string>();
  for (const f of features) {
    for (const poly of ringsOf(f.geometry)) {
      const outer = poly[0];
      if (!outer || outer.length < 4) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, near = Infinity;
      for (const [x, y] of outer as [number, number][]) {
        const dx = (x - lng) * mPerLng, dy = (y - lat) * mPerLat;
        minX = Math.min(minX, dx); maxX = Math.max(maxX, dx); minY = Math.min(minY, dy); maxY = Math.max(maxY, dy);
        near = Math.min(near, Math.hypot(dx, dy));
      }
      const holds = minX <= 0 && maxX >= 0 && minY <= 0 && maxY >= 0;
      const ok = f.layer === "landuse" ? holds || near <= OUTLINE_NEAR_M : holds && maxX - minX <= OUTLINE_MAX_M && maxY - minY <= OUTLINE_MAX_M;
      if (!ok) continue;
      const key = `${outer.length}:${outer[0]![0]},${outer[0]![1]}:${minX.toFixed(1)},${maxY.toFixed(1)}`;
      if (seen.has(key)) continue; // the same piece comes back once per tile that holds it
      seen.add(key);
      out.push([outer]);
    }
  }
  return out;
}

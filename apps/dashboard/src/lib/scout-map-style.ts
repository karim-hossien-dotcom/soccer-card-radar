/** The Scout street map's look (R6): a MapLibre style over OpenFreeMap's free OpenStreetMap vector tiles (OpenMapTiles
 * schema; no API key, no account). Flat vector shapes in the site's own colours, no satellite or raster imagery, no
 * icons (so no sprite sheet is fetched). Plain data and no imports, so node --test checks it. */

export const TILES_URL = "https://tiles.openfreemap.org/planet";
export const GLYPHS_URL = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
/** The one host the map talks to. */
export const TILE_HOST = "tiles.openfreemap.org";
/** OpenFreeMap asks for exactly this credit (openfreemap.org, "Attribution", read Dec 23 2026): the OpenMapTiles and
 * OpenStreetMap parts are required by their licences. It is always on the map, spelled out, never collapsed. */
export const ATTRIBUTION_TEXT = "OpenFreeMap © OpenMapTiles Data from OpenStreetMap";
export const ATTRIBUTION_HTML =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';

/** Site palette (globals.css). Gold is decoration only and is never a text colour here. */
export const C = {
  paper: "#F3E6C4", panel: "#FFF8E6", paper2: "#E7D7A8", ink: "#16130F", red: "#B3261E", muted: "#5B4B2A", rule: "#8C7A4B",
  water: "#C9B682", green: "#DDD3A0",
} as const;

export const SRC = "osm";
export const OUTLINE_SRC = "stadium-outline";
const NAME = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name"]];
const REGULAR = ["Noto Sans Regular"], BOLD = ["Noto Sans Bold"];
const label = (color: string, halo: string = C.panel) => ({ "text-color": color, "text-halo-color": halo, "text-halo-width": 1.6 });

type Layer = Record<string, unknown> & { id: string; type: string };

export function scoutMapStyle(): { version: 8; projection: { type: string }; glyphs: string; sources: Record<string, unknown>; layers: Layer[] } {
  const road = (id: string, classes: string[], minzoom: number, width: unknown, color: string): Layer => ({
    id, type: "line", source: SRC, "source-layer": "transportation", minzoom,
    filter: ["all", ["match", ["get", "class"], classes, true, false], ["!=", ["get", "brunnel"], "tunnel"]],
    layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": width },
  });
  const grow = (a: number, b: number, c: number) => ["interpolate", ["exponential", 1.5], ["zoom"], 8, a, 13, b, 17, c];
  return {
    version: 8,
    projection: { type: "globe" },
    glyphs: GLYPHS_URL,
    sources: {
      // The credit is drawn by the page itself (ATTRIBUTION_HTML): always open, there before the first tile arrives.
      [SRC]: { type: "vector", url: TILES_URL },
      [OUTLINE_SRC]: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": C.paper } },
      { id: "green", type: "fill", source: SRC, "source-layer": "landcover", minzoom: 9, filter: ["match", ["get", "class"], ["grass", "wood"], true, false], paint: { "fill-color": C.green, "fill-opacity": 0.6 } },
      { id: "park", type: "fill", source: SRC, "source-layer": "park", minzoom: 9, paint: { "fill-color": C.green, "fill-opacity": 0.6 } },
      { id: "water", type: "fill", source: SRC, "source-layer": "water", paint: { "fill-color": C.water } },
      { id: "river", type: "line", source: SRC, "source-layer": "waterway", minzoom: 9, paint: { "line-color": C.water, "line-width": grow(0.6, 1.6, 4) } },
      { id: "grounds", type: "fill", source: SRC, "source-layer": "landuse", minzoom: 12, filter: ["match", ["get", "class"], ["stadium", "pitch", "track"], true, false], paint: { "fill-color": C.paper2 } },
      { id: "border", type: "line", source: SRC, "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": C.muted, "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 6, 1.2], "line-opacity": 0.7 } },
      road("rail", ["rail", "transit"], 11, grow(0.4, 0.8, 1.6), C.rule),
      road("road-minor-case", ["minor", "service", "tertiary"], 13, grow(0.5, 2.6, 12), C.rule),
      road("road-major-case", ["motorway", "trunk", "primary", "secondary"], 9, grow(1.2, 4.4, 18), C.rule),
      road("road-minor", ["minor", "service", "tertiary"], 12, grow(0.3, 1.6, 10), C.panel),
      road("road-major", ["motorway", "trunk", "primary", "secondary"], 6, grow(0.7, 3.2, 16), C.panel),
      road("path", ["path", "track"], 15, 1, C.rule),
      { id: "building", type: "fill", source: SRC, "source-layer": "building", minzoom: 13, paint: { "fill-color": C.paper2, "fill-outline-color": C.rule, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 14.5, 1] } },
      // The picked stadium: filled by the page from the tiles' own polygons once the camera lands (stadiumOutline).
      { id: "stadium-fill", type: "fill", source: OUTLINE_SRC, paint: { "fill-color": C.red, "fill-opacity": 0.16 } },
      { id: "stadium-line", type: "line", source: OUTLINE_SRC, layout: { "line-join": "round" }, paint: { "line-color": C.red, "line-width": 3.5 } },
      { id: "road-name", type: "symbol", source: SRC, "source-layer": "transportation_name", minzoom: 14.5, layout: { "symbol-placement": "line", "text-field": NAME, "text-font": REGULAR, "text-size": 11.5 }, paint: label(C.muted) },
      { id: "poi", type: "symbol", source: SRC, "source-layer": "poi", minzoom: 15, filter: ["<=", ["get", "rank"], 12], layout: { "text-field": NAME, "text-font": REGULAR, "text-size": 11, "text-max-width": 8 }, paint: label(C.muted) },
      { id: "water-name", type: "symbol", source: SRC, "source-layer": "water_name", minzoom: 3, filter: ["==", ["geometry-type"], "Point"], layout: { "text-field": NAME, "text-font": REGULAR, "text-size": 11.5, "text-letter-spacing": 0.12, "text-max-width": 6 }, paint: label(C.muted, C.water) },
      { id: "place-small", type: "symbol", source: SRC, "source-layer": "place", minzoom: 10, filter: ["match", ["get", "class"], ["suburb", "village", "neighbourhood", "quarter"], true, false], layout: { "text-field": NAME, "text-font": REGULAR, "text-size": 12, "text-transform": "uppercase", "text-letter-spacing": 0.08, "text-max-width": 7 }, paint: label(C.muted) },
      { id: "place-city", type: "symbol", source: SRC, "source-layer": "place", minzoom: 4, filter: ["match", ["get", "class"], ["city", "town"], true, false], layout: { "text-field": NAME, "text-font": BOLD, "text-size": ["interpolate", ["linear"], ["zoom"], 4, 11, 10, 16], "text-max-width": 8, "symbol-sort-key": ["get", "rank"] }, paint: label(C.ink) },
      { id: "place-country", type: "symbol", source: SRC, "source-layer": "place", minzoom: 1.5, maxzoom: 7, filter: ["==", ["get", "class"], "country"], layout: { "text-field": NAME, "text-font": BOLD, "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 6, 15], "text-transform": "uppercase", "text-letter-spacing": 0.1, "text-max-width": 7, "symbol-sort-key": ["get", "rank"] }, paint: label(C.ink) },
    ],
  };
}

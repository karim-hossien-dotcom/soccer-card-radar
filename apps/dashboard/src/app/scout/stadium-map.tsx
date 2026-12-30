"use client";

import { useEffect, useRef, useState } from "react";
import { Map as MapLibre, Marker, getVersion, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { ScoutMarker } from "@/lib/scout";
import {
  diveFrame, flightIn, flightOut, globeZoom, runFlight, showsClub, showsStadium, stadiumOutline,
  type Camera, type FlightPhase, type StadiumRow, type TilePolygon,
} from "@/lib/stadium";
import { ATTRIBUTION_HTML, OUTLINE_SRC, SRC, scoutMapStyle } from "@/lib/scout-map-style";
import s from "./scout.module.css";

/** One flight request from the page. `out` = back to the whole globe. */
export type MapFlight = { nonce: number; out: boolean; city: { lat: number; lng: number }; club: string; stadium: StadiumRow | null };

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const EMPTY = { type: "FeatureCollection" as const, features: [] };

/** R6: MapLibre GL street map on OpenFreeMap vector tiles, globe projection at rest. Loaded only by the Scout page, in
 * the browser, by a dynamic import (scout-view.tsx); the SVG globe stays on screen until `onReady`, and for good after
 * `onFail`. Markers are real buttons; the canvas takes the arrow keys and +/-; a phone pans with two fingers so one
 * finger still scrolls the page. */
export default function StadiumMap({ markers, selectedId, flight, home, shown, onPick, onHome, onReady, onFail }: {
  markers: ScoutMarker[]; selectedId: string | null; flight: MapFlight | null; home: { lat: number; lng: number };
  /** false while the SVG globe is still the one on screen. */
  shown: boolean;
  onPick: (markerId: string) => void; onHome: () => void; onReady: () => void; onFail: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const pins = useRef(new Map<string, { marker: Marker; el: HTMLButtonElement }>());
  const labelRef = useRef<Marker | null>(null);
  const run = useRef(0);
  const cb = useRef({ onPick, onHome, onReady, onFail });
  cb.current = { onPick, onHome, onReady, onFail };
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<FlightPhase>("rest");
  const [free, setFree] = useState(false); // the user moved the map by hand: offer the way back
  const [outline, setOutline] = useState(0);
  const homeView = () => ({ ...home, zoom: globeZoom(holderRef.current?.clientWidth ?? 600, home.lat) });

  const endFlight = () => { run.current++; };
  useEffect(() => {
    let map: MapLibre;
    let live = true;
    try {
      // The worker ships as its own file: next.config.js copies it into public/ (same origin, behind the login).
      setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.mjs?v=${getVersion()}`);
      const h = homeView();
      map = new MapLibre({
        container: holderRef.current!, style: scoutMapStyle() as never, center: [h.lng, h.lat], zoom: h.zoom,
        attributionControl: false, maxPitch: 60, minZoom: 0, maxZoom: 18, fadeDuration: 150,
        cooperativeGestures: window.matchMedia("(pointer: coarse)").matches,
      });
    } catch { cb.current.onFail(); return; }
    mapRef.current = map;
    let loaded = false;
    map.on("error", () => { if (live && !loaded) cb.current.onFail(); }); // style, tiles or worker refused before the first frame
    map.once("load", () => { if (!live) return; loaded = true; setReady(true); cb.current.onReady(); });
    const canvas = map.getCanvas();
    canvas.setAttribute("aria-label", "Map of club cities and stadiums. Arrow keys move it, plus and minus zoom; markers open a club's players.");
    const box = boxRef.current!;
    const sync = () => { const c = map.getCenter(); box.dataset.center = `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`; box.dataset.zoom = map.getZoom().toFixed(2); box.dataset.pitch = map.getPitch().toFixed(0); };
    map.on("move", sync); sync();
    // A drag, pinch, wheel or key press by the user ends any flight in progress: the camera is his now.
    map.on("movestart", (e) => { if ((e as { originalEvent?: unknown }).originalEvent) { run.current++; setFree(true); setPhase((p) => (p === "city" || p === "stadium" || p === "home" ? "rest" : p)); } });
    const drawnPins = pins.current;
    return () => { live = false; endFlight(); drawnPins.clear(); labelRef.current = null; mapRef.current = null; map.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The map is laid out under the globe while it loads; once shown it must measure its box again.
  useEffect(() => { if (shown) mapRef.current?.resize(); }, [shown]);

  // Club-city markers: one button each, same labels as the SVG globe.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const keep = new Set(markers.map((m) => m.id));
    for (const [id, p] of pins.current) if (!keep.has(id)) { p.marker.remove(); pins.current.delete(id); }
    for (const m of markers) {
      const label = `${m.city || "Club city"}: ${m.clubs.join(", ") || "club"}, ${m.playerIds.length} ${m.playerIds.length === 1 ? "player" : "players"}`;
      let p = pins.current.get(m.id);
      if (!p) {
        const el = document.createElement("button");
        el.type = "button"; el.className = s.pin; el.dataset.marker = m.id;
        el.addEventListener("click", (e) => { e.stopPropagation(); cb.current.onPick(m.id); });
        p = { el, marker: new Marker({ element: el, opacityWhenCovered: "0" }).setLngLat([m.lng, m.lat]).addTo(map) };
        pins.current.set(m.id, p);
      }
      const on = m.id === selectedId;
      p.el.setAttribute("aria-label", label); p.el.title = label;
      p.el.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) p.el.dataset.on = "1"; else delete p.el.dataset.on;
    }
  }, [markers, selectedId, ready]);

  // The flight.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !flight) return;
    const me = ++run.current;
    map.stop();
    setFree(false); setOutline(0);
    void (map.getSource(OUTLINE_SRC) as GeoJSONSource | undefined)?.setData(EMPTY);
    const reduced = calm();
    const plan = flight.out ? flightOut(homeView(), reduced) : flightIn({ city: flight.city, stadium: flight.stadium, reduced });
    const camera = {
      move: (to: Camera, ms: number) => new Promise<void>((done) => {
        const view = { center: [to.lng, to.lat] as [number, number], zoom: to.zoom, pitch: to.pitch, bearing: to.bearing };
        if (ms <= 0) { map.jumpTo(view); done(); return; }
        // essential: the reduced-motion choice is already made above (ms 0), so the library must not skip these.
        const dive = (left: number) => { map.once("moveend", () => done()); map.flyTo({ ...view, duration: left, essential: true, curve: 1.3 }); };
        // From the whole globe the camera is driven frame by frame (diveFrame): the turn, the zoom and the tilt overlap,
        // so it is one move with no stop. The turn starts at the resting zoom (every tile for that is on screen); a
        // straight flyTo would spend the turn zoomed into tiles that have not arrived yet.
        if (map.getZoom() < 4 && to.zoom > 8) {
          const c = map.getCenter(), from: Camera = { lng: c.lng, lat: c.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
          const mine = run.current, t0 = performance.now();
          const frame = () => {
            if (run.current !== mine || mapRef.current !== map) { done(); return; } // a newer flight, the user's own drag, or the page left
            const t = Math.min(1, (performance.now() - t0) / ms), at = diveFrame(from, to, t);
            map.jumpTo({ center: [at.lng, at.lat], zoom: at.zoom, pitch: at.pitch, bearing: at.bearing });
            if (t < 1) requestAnimationFrame(frame); else done();
          };
          requestAnimationFrame(frame);
        } else dive(ms);
      }),
    };
    void runFlight(plan, camera, setPhase, () => run.current !== me);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flight?.nonce, ready]);

  // Stadium name label, and the outline once the tiles under the camera are in.
  const stadium = flight && !flight.out ? flight.stadium : null;
  const withStadium = !!stadium && showsStadium(phase);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !stadium || !withStadium) { labelRef.current?.remove(); labelRef.current = null; return; }
    const el = document.createElement("div");
    el.className = s.stadiumLabel; el.dataset.stadiumLabel = ""; el.textContent = stadium.stadium;
    labelRef.current = new Marker({ element: el, anchor: "bottom", offset: [0, -14] }).setLngLat([stadium.lng, stadium.lat]).addTo(map);
    return () => { labelRef.current?.remove(); labelRef.current = null; };
  }, [stadium, withStadium]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !stadium || phase !== "landed-stadium") return;
    const draw = () => {
      const src = map.getSource(OUTLINE_SRC) as GeoJSONSource | undefined;
      if (!src) return;
      const read = (layer: "landuse" | "building", filter?: unknown): TilePolygon[] =>
        map.querySourceFeatures(SRC, { sourceLayer: layer, ...(filter ? { filter: filter as never } : {}) }).map((f) => ({ layer, geometry: f.geometry as TilePolygon["geometry"] }));
      const polys = stadiumOutline([...read("landuse", ["==", ["get", "class"], "stadium"]), ...read("building")], stadium.lng, stadium.lat);
      void src.setData({ type: "FeatureCollection", features: polys.map((coordinates) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates } })) });
      setOutline(polys.length);
    };
    if (map.areTilesLoaded()) draw();
    map.on("idle", draw);
    return () => { map.off("idle", draw); };
  }, [stadium, phase]);

  const club = !!flight && !flight.out && showsClub(phase);
  const away = phase !== "rest" && phase !== "home";
  return (
    <div
      ref={boxRef} className={s.mapBox} data-map data-shown={shown ? "1" : "0"} data-phase={phase} data-outline={outline}
      data-flying={phase === "city" || phase === "stadium" || phase === "home" ? "1" : "0"}
    >
      <div ref={holderRef} className={s.mapHolder} />
      {flight && club && (
        <div className={s.clubLabel} data-club-label aria-hidden="true">
          <b>{flight.club}</b>
          {stadium && <span>{stadium.stadium}</span>}
        </div>
      )}
      {(away || free) && phase !== "city" && phase !== "stadium" && (
        <button type="button" className={`btn ${s.home}`} onClick={() => cb.current.onHome()}>Whole globe</button>
      )}
      <p className={s.credit} data-credit dangerouslySetInnerHTML={{ __html: ATTRIBUTION_HTML }} />
    </div>
  );
}

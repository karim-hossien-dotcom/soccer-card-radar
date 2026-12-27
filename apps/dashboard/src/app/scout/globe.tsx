"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { geoGraticule10, geoOrthographic, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import atlas from "world-atlas/countries-110m.json";
import { CITY_ZOOM, HOME_ZOOM, dragIntent, dragView, facing, flyFrame, type GlobeView, type ScoutMarker } from "@/lib/scout";
import s from "./scout.module.css";

const SIZE = 600, R = 280, FLY_MS = 1200;
const topo = atlas as unknown as Topology<{ land: GeometryCollection; countries: GeometryCollection }>;
const LAND = feature(topo, topo.objects.land);
const BORDERS = mesh(topo, topo.objects.countries, (a, b) => a !== b);
const GRATICULE = geoGraticule10();

export type FlyTarget = { lat: number; lng: number; zoom: number; nonce: number };

/** Orthographic globe on SVG (d3-geo, 110m land): drag to spin, markers are buttons, `target` starts a fly-to. */
export default function Globe({ markers, selectedId, target, start, onPick, onHome }: {
  markers: ScoutMarker[]; selectedId: string | null; target: FlyTarget | null; start: GlobeView;
  onPick: (markerId: string) => void; onHome?: () => void;
}) {
  const [view, setView] = useState<GlobeView>(start);
  const [flying, setFlying] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const svgRef = useRef<SVGSVGElement>(null);
  const raf = useRef(0);
  const drag = useRef<{ id: number; x: number; y: number; x0: number; y0: number; moved: number; mode: "wait" | "spin" | "scroll"; from: GlobeView } | null>(null);

  const fly = (to: GlobeView) => {
    cancelAnimationFrame(raf.current);
    const from = viewRef.current;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setView(flyFrame(from, to, 1)); setFlying(false); return; }
    setFlying(true);
    let t0 = 0;
    const step = (now: number) => {
      if (!t0) t0 = now;
      const t = Math.min(1, (now - t0) / FLY_MS);
      setView(flyFrame(from, to, t));
      if (t < 1) raf.current = requestAnimationFrame(step); else setFlying(false);
    };
    raf.current = requestAnimationFrame(step);
  };
  useEffect(() => {
    if (target) fly({ lng: target.lng, lat: target.lat, zoom: target.zoom });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.nonce]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button !== 0) return; // a second finger or a side button never starts or steers a spin
    cancelAnimationFrame(raf.current);
    setFlying(false);
    const id = e.pointerId, touch = e.pointerType !== "mouse";
    drag.current = { id, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0, mode: "wait", from: viewRef.current };
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== d.id || d.mode === "scroll") return;
      // A finger that starts a page scroll on the globe must not tilt it: nothing moves until the drag is mostly sideways.
      if (d.mode === "wait") {
        d.mode = dragIntent(ev.clientX - d.x0, ev.clientY - d.y0, touch);
        if (d.mode !== "spin") return;
      }
      const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
      d.x = ev.clientX; d.y = ev.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
      const px = ((svgRef.current?.clientWidth ?? SIZE) / SIZE) * R * viewRef.current.zoom;
      setView((v) => dragView(v, dx, dy, px));
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      // The browser took the gesture for a scroll after all: put the globe back where the finger found it.
      if (ev.type === "pointercancel" && drag.current) setView(drag.current.from);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setTimeout(() => { drag.current = null; }, 0); // after the click that follows pointerup
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  /** A click that ends a drag is not a pick. */
  const pick = (id: string) => { if ((drag.current?.moved ?? 0) < 6) onPick(id); };
  const onKey = (e: React.KeyboardEvent) => {
    const step = 12 / view.zoom;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const k = d[e.key];
    if (!k) return;
    e.preventDefault();
    cancelAnimationFrame(raf.current);
    setFlying(false);
    setView((v) => flyFrame(v, { lng: v.lng + k[0], lat: v.lat + k[1], zoom: v.zoom }, 1));
  };

  const { land, borders, grid, dots } = useMemo(() => {
    const projection = geoOrthographic().translate([SIZE / 2, SIZE / 2]).scale(R * view.zoom).rotate([-view.lng, -view.lat]).clipAngle(90).precision(0.3);
    const path = geoPath(projection);
    return {
      land: path(LAND) ?? "", borders: path(BORDERS) ?? "", grid: path(GRATICULE) ?? "",
      dots: markers.filter((m) => facing(view, m.lat, m.lng)).map((m) => ({ m, xy: projection([m.lng, m.lat]) })).filter((d): d is { m: ScoutMarker; xy: [number, number] } => !!d.xy),
    };
  }, [view, markers]);
  const zoomed = view.zoom > HOME_ZOOM + 0.01;

  return (
    <div className={s.globeBox} data-globe data-flying={flying ? "1" : "0"} data-center={`${view.lat.toFixed(2)},${view.lng.toFixed(2)}`} data-zoom={view.zoom.toFixed(2)}>
      <svg
        ref={svgRef} viewBox={`0 0 ${SIZE} ${SIZE}`} className={s.globe} role="application" tabIndex={0}
        aria-label="Globe of club cities. Drag sideways or use the arrow keys to spin; markers open a club's players."
        onPointerDown={onPointerDown} onKeyDown={onKey}
      >
        <defs>
          <radialGradient id="scout-ocean" cx="38%" cy="32%" r="75%">
            <stop offset="0%" style={{ stopColor: "var(--paper-2)" }} /><stop offset="45%" style={{ stopColor: "color-mix(in srgb, var(--paper-2) 78%, var(--rule-soft))" }} /><stop offset="78%" style={{ stopColor: "color-mix(in srgb, var(--paper-2) 35%, var(--rule-soft))" }} /><stop offset="100%" style={{ stopColor: "var(--rule-soft)" }} />
          </radialGradient>
        </defs>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R * view.zoom} fill="url(#scout-ocean)" />
        <path d={grid} className={s.grid} />
        <path d={land} className={s.land} />
        <path d={borders} className={s.borders} />
        {/* The picked city is drawn last (on top) and is the only one labelled: neighbours' labels collide at city zoom. */}
        {[...dots].sort((a, b) => Number(a.m.id === selectedId) - Number(b.m.id === selectedId)).map(({ m, xy }) => {
          const on = m.id === selectedId;
          const label = `${m.city || "Club city"}: ${m.clubs.join(", ") || "club"}, ${m.playerIds.length} ${m.playerIds.length === 1 ? "player" : "players"}`;
          return (
            <g
              key={m.id} transform={`translate(${xy[0].toFixed(1)},${xy[1].toFixed(1)})`} className={s.marker} data-marker={m.id} data-on={on ? "1" : undefined}
              role="button" tabIndex={0} aria-label={label} aria-pressed={on}
              onClick={() => pick(m.id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onPick(m.id); } }}
            >
              <title>{label}</title>
              <circle r={30} className={s.hit} />
              {on && <circle r={18} className={s.pulse} />}
              <circle r={on ? 10 : 8} className={s.dot} />
              {on && m.city && <text x={16} y={5} className={s.cityLabel}>{m.city}</text>}
            </g>
          );
        })}
      </svg>
      {zoomed && !flying && <button type="button" className={`btn ${s.home}`} onClick={() => { fly({ lng: view.lng, lat: view.lat, zoom: HOME_ZOOM }); onHome?.(); }}>Whole globe</button>}
    </div>
  );
}

export const cityTarget = (m: ScoutMarker, nonce: number): FlyTarget => ({ lat: m.lat, lng: m.lng, zoom: CITY_ZOOM, nonce });

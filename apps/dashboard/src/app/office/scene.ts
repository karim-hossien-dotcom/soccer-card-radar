import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, EdgesGeometry,
  Euler, Float32BufferAttribute, Group, HemisphereLight, IcosahedronGeometry, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, RingGeometry, Scene, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace,
  TorusGeometry, Vector2, Vector3, WebGLRenderer, Box3,
} from "three";
import { clipLines, screenText, type DeskState, type Screen, type Station, type StationId } from "@/lib/office";
import { AVATARS, type Avatar, type Look } from "@/lib/office-game";
import { CUBICLES, DEPTH, DESK, ENTRANCE, FURNITURE, ROOM, WIDTH, boom, cubicle, deskAt, route, standAt, walk, type Pt } from "@/lib/office-room";

/**
 * O1: the 3D office. Everything is built here from boxes, cylinders and canvas text; no model, photo, logo or crest.
 * The still parts are merged into one mesh with vertex colours, so a phone draws the room in a handful of calls.
 * A figure's hands move only while its job is really running. Nothing is drawn while the picture is still.
 * O2: the visitor is a figure too, seen from behind and above.
 */

const C = {
  paper: "#F3E6C4", panel: "#FFF8E6", paper2: "#E7D7A8", ink: "#16130F", gold: "#C9A227", red: "#B3261E", redDark: "#8E1F1F",
  green: "#0A6B48", wood: "#A9824A", woodDark: "#6E5128", steel: "#8C7A4B", leaf: "#2F7A4F", floor: "#D9C48E", wall: "#EBDBB2",
};
/** Monitor light: colour on the dark screen, and how strong the light around it is. */
const LIGHT: Record<DeskState, { color: string; glow: number }> = {
  running: { color: "#4FE0A0", glow: 0.95 }, open: { color: "#FFB23E", glow: 0.6 }, stalled: { color: "#FF6A5C", glow: 0.75 },
  complete: { color: "#F3E6C4", glow: 0 }, none: { color: "#B9A66F", glow: 0 },
};

const M = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1));

/** Collects painted shapes and merges them: one flat-shaded mesh plus one set of ink outlines. */
class Kit {
  private pos: number[] = []; private col: number[] = []; private nor: number[] = []; private ink: number[] = [];
  constructor(public at = new Matrix4()) {}
  add(geo: BufferGeometry, color: string, m = new Matrix4(), outline = false) {
    const full = this.at.clone().multiply(m);
    if (outline) { const e = new EdgesGeometry(geo, 30).applyMatrix4(full); this.ink.push(...e.getAttribute("position").array); e.dispose(); }
    const flat = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(full);
    flat.computeVertexNormals();
    const p = flat.getAttribute("position"), c = new Color(color);
    this.pos.push(...p.array); this.nor.push(...flat.getAttribute("normal").array);
    for (let i = 0; i < p.count; i++) this.col.push(c.r, c.g, c.b);
    flat.dispose(); geo.dispose();
  }
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, o: { ry?: number; rx?: number; rz?: number; plain?: boolean } = {}) {
    this.add(new BoxGeometry(w, h, d), color, M(x, y, z, o.ry, o.rx, o.rz), !o.plain);
  }
  cyl(top: number, bottom: number, h: number, color: string, x: number, y: number, z: number, seg = 10) {
    this.add(new CylinderGeometry(top, bottom, h, seg), color, M(x, y, z));
  }
  ball(r: number, color: string, x: number, y: number, z: number, detail = 1) { this.add(new IcosahedronGeometry(r, detail), color, M(x, y, z)); }
  /** A tapered rod between two points: arms, legs, lamp stands. */
  rod(a: [number, number, number], b: [number, number, number], r0: number, r1: number, color: string) {
    const p = new Vector3(...a), q = new Vector3(...b), d = q.clone().sub(p);
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize());
    this.add(new CylinderGeometry(r1, r0, d.length(), 7), color, new Matrix4().compose(p.add(q).multiplyScalar(0.5), turn, new Vector3(1, 1, 1)));
  }
  build(paint: MeshLambertMaterial, line: LineBasicMaterial): Group {
    const g = new Group(), geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("normal", new Float32BufferAttribute(this.nor, 3));
    geo.setAttribute("color", new Float32BufferAttribute(this.col, 3));
    const mesh = new Mesh(geo, paint);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    if (this.ink.length) g.add(new LineSegments(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(this.ink, 3)), line));
    return g;
  }
}

const LOOKS: Record<StationId, Look> = {
  prices: { skin: "#C98F62", hair: "#2A1B12", shirt: C.green, style: "short" },
  players: { skin: "#8A5A3A", hair: "#16130F", shirt: C.red, style: "curly" },
  photos: { skin: "#E8B992", hair: "#7A3F1D", shirt: "#35556B", style: "bun" },
  watchlist: { skin: "#D9A273", hair: "#3B2A1E", shirt: C.gold, style: "cap" },
  ebay: { skin: "#F0C7A2", hair: "#B98436", shirt: "#7A3B5E", style: "long" },
  veriswap: { skin: "#6B432A", hair: "#16130F", shirt: "#D0632B", style: "short" },
  social: { skin: "#C68A5E", hair: "#4A2414", shirt: "#2F7F86", style: "long" },
  front: { skin: "#E3B086", hair: "#5B5148", shirt: C.redDark, style: "bun" },
};
const SEAT = { x: -0.95, z: 1.32, turn: -0.5 }; // in the cubicle; turned towards the monitors

/** Seated at the origin, facing -z. Forearms are separate: they are the only moving part. */
function person(k: Kit, l: Look) {
  const trousers = "#3D3220";
  k.cyl(0.2, 0.24, 0.05, C.ink, 0, 0.03, 0.04); k.cyl(0.03, 0.03, 0.4, C.ink, 0, 0.24, 0.04);
  k.box(0.46, 0.07, 0.44, C.woodDark, 0, 0.46, 0.04); k.box(0.42, 0.5, 0.06, C.woodDark, 0, 0.86, 0.27);
  k.add(new CylinderGeometry(0.19, 0.15, 0.5, 8), l.shirt, M(0, 0.79, 0.04, Math.PI / 8));
  k.ball(0.17, l.shirt, 0, 1.0, 0.04);
  for (const s of [-1, 1]) {
    k.rod([0.1 * s, 0.56, 0.02], [0.12 * s, 0.53, -0.4], 0.09, 0.075, trousers);
    k.rod([0.12 * s, 0.53, -0.4], [0.12 * s, 0.1, -0.36], 0.07, 0.055, trousers);
    k.box(0.11, 0.08, 0.24, C.ink, 0.12 * s, 0.04, -0.42, { plain: true });
    k.ball(0.085, l.shirt, 0.21 * s, 1.03, 0.03);
    k.rod([0.22 * s, 1.03, 0.03], [0.27 * s, 0.82, -0.12], 0.07, 0.055, l.shirt);
  }
  head(k, l);
}
/** Neck, head and hair, for a seated figure; a standing one lifts the kit. */
function head(k: Kit, l: Look) {
  k.cyl(0.055, 0.06, 0.12, l.skin, 0, 1.18, 0.02, 7);
  k.ball(0.155, l.skin, 0, 1.36, 0, 2);
  k.ball(0.026, l.skin, 0, 1.345, -0.155, 0);
  for (const s of [-1, 1]) { k.ball(0.019, C.ink, 0.056 * s, 1.385, -0.142, 0); k.ball(0.035, l.skin, 0.152 * s, 1.355, 0.01, 0); }
  // The hair is a shell tipped back, so the face stays clear.
  const shell = (r: number, theta: number) => k.add(new SphereGeometry(r, 10, 6, 0, Math.PI * 2, 0, theta), l.hair, M(0, 1.375, 0.018, 0, 0.42));
  if (l.style === "curly") for (const [x, y, z] of [[0, 1.52, 0], [0.1, 1.48, -0.03], [-0.1, 1.48, -0.03], [0.12, 1.42, 0.08], [-0.12, 1.42, 0.08], [0, 1.46, 0.12], [0, 1.36, 0.14]] as const) k.ball(0.085, l.hair, x, y, z);
  else shell(0.172, l.style === "cap" ? 1.3 : 1.75);
  if (l.style === "bun") k.ball(0.075, l.hair, 0, 1.54, 0.1);
  if (l.style === "long") k.box(0.27, 0.3, 0.09, l.hair, 0, 1.24, 0.13, { plain: true });
  if (l.style === "cap") { k.add(new SphereGeometry(0.182, 10, 5, 0, Math.PI * 2, 0, 1.4), C.red, M(0, 1.385, 0.005, 0, 0.1)); k.box(0.2, 0.02, 0.14, C.red, 0, 1.42, -0.2, { plain: true, rx: -0.12 }); }
}
function forearm(s: number, l: Look, paint: MeshLambertMaterial, line: LineBasicMaterial): Group {
  const k = new Kit(); // pivots at the elbow
  k.rod([0, 0, 0], [-0.1 * s, 0.0, -0.3], 0.052, 0.04, l.shirt);
  k.ball(0.05, l.skin, -0.11 * s, 0.005, -0.34);
  const g = k.build(paint, line);
  g.position.set(0.27 * s, 0.81, -0.12);
  return g;
}

const HIP = 0.84, SHOULDER = 1.34;
/** The visitor, standing at the origin and facing -z, in a plain football kit. Legs and arms swing from hip and shoulder. */
function walker(l: Look, paint: MeshLambertMaterial, line: LineBasicMaterial) {
  const body = new Kit(), shorts = "#2B2620";
  body.add(new CylinderGeometry(0.2, 0.155, 0.52, 8), l.shirt, M(0, 1.12, 0, Math.PI / 8));
  body.ball(0.17, l.shirt, 0, 1.33, 0); body.cyl(0.165, 0.18, 0.14, shorts, 0, 0.86, 0, 8);
  for (const s of [-1, 1]) body.ball(0.085, l.shirt, 0.21 * s, SHOULDER, 0);
  body.at = M(0, 0.3, -0.01);
  head(body, l);
  const limb = (x: number, y: number, draw: (k: Kit) => void) => { const k = new Kit(); draw(k); const g = k.build(paint, line); g.position.set(x, y, 0); return g; };
  const legs = [-1, 1].map((s) => limb(0.095 * s, HIP, (k) => {
    k.rod([0, 0.02, 0], [0, -0.3, 0], 0.095, 0.1, shorts); k.rod([0, -0.28, 0], [0, -0.45, 0], 0.062, 0.055, l.skin);
    k.rod([0, -0.43, 0], [0, -0.78, 0], 0.062, 0.045, l.shirt); k.box(0.11, 0.08, 0.25, C.ink, 0, -0.8, -0.05, { plain: true });
  }));
  const arms = [-1, 1].map((s) => limb(0.24 * s, SHOULDER, (k) => {
    k.rod([0, 0, 0], [0.04 * s, -0.24, 0], 0.07, 0.062, l.shirt); k.rod([0.04 * s, -0.22, 0], [0.05 * s, -0.48, -0.04], 0.045, 0.036, l.skin); k.ball(0.048, l.skin, 0.05 * s, -0.51, -0.05);
  }));
  const figure = new Group().add(body.build(paint, line), ...legs, ...arms);
  // The room's shadows are drawn once, so a moving figure stays out of them; it gets a soft spot on the floor instead.
  figure.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
  return { figure, swing(phase: number, amount: number) {
    const a = Math.sin(phase) * amount;
    legs[0]!.rotation.x = a * 0.62; legs[1]!.rotation.x = -a * 0.62; arms[0]!.rotation.x = -a * 0.5; arms[1]!.rotation.x = a * 0.5;
    figure.position.y = Math.abs(Math.cos(phase)) * 0.035 * amount;
  } };
}
const scrap = (o: Group) => o.traverse((x) => (x as Mesh).geometry?.dispose());

/** One small thing per department on the desk or the floor, so the desks tell themselves apart. */
function props(k: Kit, id: StationId) {
  const top = 0.76;
  const plant = (x: number, y: number, z: number, s = 1) => {
    k.cyl(0.13 * s, 0.1 * s, 0.2 * s, C.red, x, y + 0.1 * s, z, 8);
    for (let i = 0; i < 6; i++) { const a = i * 1.05; k.rod([x, y + 0.18 * s, z], [x + Math.cos(a) * 0.2 * s, y + (0.42 + (i % 2) * 0.16) * s, z + Math.sin(a) * 0.2 * s], 0.045 * s, 0.008, C.leaf); }
  };
  const slab = (x: number, y: number, z: number, color: string, ry = 0) => {
    k.box(0.17, 0.27, 0.025, C.panel, x, y + 0.135, z, { ry, rx: -0.15 }); k.box(0.125, 0.16, 0.03, color, x, y + 0.11, z, { ry, rx: -0.15, plain: true });
  };
  const mug = (x: number, z: number, c: string) => k.cyl(0.045, 0.04, 0.1, c, x, top + 0.05, z, 9);
  if (id === "prices") { k.box(0.2, 0.05, 0.28, C.ink, 1.4, top + 0.03, 0.72); k.box(0.15, 0.02, 0.07, C.gold, 1.4, top + 0.065, 0.63, { plain: true }); for (let i = 0; i < 5; i++) k.cyl(0.07, 0.07, 0.03, C.gold, -1.5, top + 0.015 + i * 0.031, 0.3, 12); }
  if (id === "players") { k.ball(0.17, "#35556B", 1.42, top + 0.32, 0.42, 2); k.cyl(0.02, 0.09, 0.14, C.woodDark, 1.42, top + 0.07, 0.42); k.add(new TorusGeometry(0.2, 0.013, 5, 20), C.gold, M(1.42, top + 0.32, 0.42, 0.4)); mug(-1.45, 0.35, C.red); }
  if (id === "photos") {
    k.box(0.26, 0.18, 0.16, C.ink, 1.38, 1.32, 1.75); k.add(new CylinderGeometry(0.07, 0.08, 0.13, 10), C.steel, M(1.24, 1.32, 1.75, 0, 0, Math.PI / 2));
    for (const a of [0.3, 2.4, 4.5]) k.rod([1.38, 1.24, 1.75], [1.38 + Math.cos(a) * 0.27, 0, 1.75 + Math.sin(a) * 0.27], 0.018, 0.02, C.woodDark);
    slab(1.45, top, 0.55, C.gold, -0.4);
  }
  if (id === "watchlist") { k.rod([1.42, top, 0.6], [1.42, top + 0.24, 0.6], 0.03, 0.02, C.woodDark); k.rod([1.42, top + 0.2, 0.76], [1.42, top + 0.42, 0.34], 0.045, 0.075, C.gold); mug(-1.45, 0.35, C.green); }
  if (id === "ebay") { for (const [x, y, z, w] of [[1.3, 0.2, 1.7, 0.5], [1.36, 0.53, 1.72, 0.36], [1.25, 0.16, 2.2, 0.36]] as const) { k.box(w, w * 0.72, w * 0.9, C.wood, x, y, z, { ry: 0.12 }); k.box(0.06, w * 0.73, w * 0.91, C.paper2, x, y, z, { ry: 0.12, plain: true }); } mug(-1.45, 0.35, C.gold); }
  if (id === "veriswap") { slab(1.3, top, 0.6, C.red, -0.35); slab(1.52, top, 0.48, C.green, -0.35); slab(-1.45, top, 0.28, C.gold, 0.3); }
  if (id === "social") { k.add(new TorusGeometry(0.2, 0.025, 6, 22), C.panel, M(1.36, 1.5, 1.6, -0.9)); k.rod([1.36, 0, 1.6], [1.36, 1.3, 1.6], 0.02, 0.015, C.ink); k.cyl(0.16, 0.18, 0.03, C.ink, 1.36, 0.015, 1.6); k.box(0.1, 0.2, 0.015, C.ink, 1.36, 1.5, 1.6, { ry: -0.9 }); mug(-1.45, 0.35, C.red); }
  if (id === "front") { k.add(new SphereGeometry(0.09, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), C.gold, M(1.35, top + 0.02, 0.72)); k.cyl(0.1, 0.1, 0.02, C.ink, 1.35, top + 0.01, 0.72, 12); k.ball(0.018, C.ink, 1.35, top + 0.12, 0.72, 0); plant(-1.45, top, 0.32, 0.8); }
  if (id === "photos" || id === "social") plant(-1.45, id === "photos" ? top : 0, id === "photos" ? 0.32 : 2.1, id === "photos" ? 0.7 : 1.6);
}

const SCREEN = { w: 1.5, h: 0.86, px: 1024, py: 587 };
const monitors = (n: number) => (n === 1 ? [{ y: 1.36, s: 1.12 }] : [{ y: 2.18, s: 1 }, { y: 1.27, s: 1 }]);
const MONITOR = { x: 0.4, z: 0.34 };
const backHeight = (n: number) => (n === 1 ? 2.05 : 2.75);

function buildWorld(list: Station[], paint: MeshLambertMaterial, line: LineBasicMaterial, scene: Scene) {
  const w = ROOM.x1 - ROOM.x0, d = ROOM.z1 - ROOM.z0, cz = (ROOM.z0 + ROOM.z1) / 2, H = 4.2;
  // The shell casts no shadow, and its walls are single-sided: seen from outside (the opening view) they are not there.
  const shell = new Kit();
  const flat = (pw: number, ph: number, color: string, m: Matrix4) => shell.add(new PlaneGeometry(pw, ph), color, m);
  const lay = (x0: number, x1: number, z0: number, z1: number, color: string, y: number) => flat(x1 - x0, z1 - z0, color, M((x0 + x1) / 2, y, (z0 + z1) / 2, 0, -Math.PI / 2));
  lay(ROOM.x0, ROOM.x1, ROOM.z0, ROOM.z1, C.floor, 0);
  for (let i = 0; i < 18; i += 1) for (let j = i % 2; j < 14.5; j += 2) lay(ROOM.x0 + i, ROOM.x0 + i + 1, ROOM.z0 + j, Math.min(ROOM.z1, ROOM.z0 + j + 1), "#D2BB82", 0.004);
  lay(-0.75, 0.75, -4.0, 2.0, C.red, 0.012); lay(-8.4, 8.4, -4.05, -2.55, C.red, 0.01); // the red walkway
  for (const s of [-1, 1]) lay(s * 0.62 - 0.03, s * 0.62 + 0.03, -2.5, 2.0, C.panel, 0.016);
  // A small pitch at the entrance.
  lay(-5, 5, 2.1, 6.1, C.green, 0.012);
  const chalk = (x0: number, x1: number, z0: number, z1: number) => lay(x0, x1, z0, z1, C.panel, 0.02);
  chalk(-4.8, 4.8, 2.25, 2.32); chalk(-4.8, 4.8, 5.88, 5.95); chalk(-4.8, -4.73, 2.25, 5.95); chalk(4.73, 4.8, 2.25, 5.95); chalk(-0.035, 0.035, 2.25, 5.95);
  for (const s of [-1, 1]) { chalk(Math.min(s * 4.8, s * 3.6), Math.max(s * 4.8, s * 3.6), 3.0, 3.07); chalk(Math.min(s * 4.8, s * 3.6), Math.max(s * 4.8, s * 3.6), 5.13, 5.2); chalk(s * 3.6 - 0.035, s * 3.6 + 0.035, 3.0, 5.2); }
  shell.add(new RingGeometry(0.86, 0.93, 40), C.panel, M(0, 0.02, 4.1, 0, -Math.PI / 2));
  flat(w, H, C.wall, M(0, H / 2, ROOM.z0)); flat(w, H, C.wall, M(0, H / 2, ROOM.z1, Math.PI));
  flat(d, H, C.wall, M(ROOM.x0, H / 2, cz, Math.PI / 2)); flat(d, H, C.wall, M(ROOM.x1, H / 2, cz, -Math.PI / 2));
  const band = (y: number, h: number, color: string, g = 0.012) => {
    flat(w, h, color, M(0, y, ROOM.z0 + g)); flat(w, h, color, M(0, y, ROOM.z1 - g, Math.PI));
    flat(d, h, color, M(ROOM.x0 + g, y, cz, Math.PI / 2)); flat(d, h, color, M(ROOM.x1 - g, y, cz, -Math.PI / 2));
  };
  band(0.12, 0.24, C.ink); band(3.35, 0.1, C.red);
  const room = shell.build(paint, line);
  (room.children[0] as Mesh).castShadow = false;
  scene.add(room);

  const k = new Kit();
  // Framed "cards" on the side walls: plain colour blocks, no player and no real design.
  const tint = [C.green, C.red, C.gold, "#35556B", C.redDark, C.gold];
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const x = s * (ROOM.x1 - 0.04), z = -6.4 + i * 2.05;
    k.box(0.05, 1.15, 0.84, C.ink, x, 2.3, z); k.box(0.07, 1.0, 0.7, C.panel, x, 2.3, z, { plain: true });
    k.box(0.09, 0.66, 0.54, tint[(i + (s > 0 ? 2 : 0)) % 6]!, x, 2.39, z, { plain: true }); k.box(0.1, 0.07, 0.4, C.ink, x, 1.93, z, { plain: true });
    k.box(0.1, 0.3, 0.22, C.paper, x, 2.28, z, { plain: true }); k.box(0.1, 0.16, 0.16, C.paper, x, 2.54, z, { plain: true });
  }
  const { bench, shelf } = FURNITURE;
  k.box(0.8, 0.12, 2.4, C.redDark, (bench.x0 + bench.x1) / 2, 0.46, 4.4); k.box(0.12, 0.6, 2.4, C.redDark, bench.x0 + 0.06, 0.8, 4.4);
  for (const z of [3.4, 5.4]) k.box(0.7, 0.4, 0.1, C.ink, (bench.x0 + bench.x1) / 2, 0.2, z);
  const sx = (shelf.x0 + shelf.x1) / 2;
  for (const y of [0.05, 0.65, 1.25, 1.85]) k.box(0.6, 0.06, 2.8, C.woodDark, sx, y, 4.2);
  for (const z of [2.83, 5.57]) k.box(0.6, 1.85, 0.06, C.woodDark, sx, 0.93, z);
  for (let i = 0; i < 5; i++) { // cups and card boxes
    const z = 3.15 + i * 0.52;
    k.cyl(0.11, 0.05, 0.2, C.gold, sx, 1.46, z, 9); k.cyl(0.07, 0.09, 0.07, C.ink, sx, 1.32, z, 8);
    k.box(0.36, 0.3, 0.36, i % 2 ? C.panel : C.red, sx, 0.84, z); k.box(0.36, 0.34, 0.4, i % 2 ? C.wood : C.paper2, sx, 0.26, z);
  }
  // Football on the centre spot.
  k.ball(0.14, C.panel, 0.55, 0.15, 3.6, 1);
  for (const [x, y, z] of [[0, 0.13, 0.03], [0.1, 0.05, 0.07], [-0.09, 0.06, 0.08], [0.02, -0.02, 0.135]] as const) k.ball(0.035, C.ink, 0.55 + x, 0.15 + y, 3.6 + z, 0);
  // Big plants against the back wall and at the entrance corners.
  for (const [x, z] of [[0, -7.5], [-8.5, 2.2], [8.5, 2.2]] as const) {
    k.cyl(0.27, 0.2, 0.45, C.ink, x, 0.23, z, 9);
    for (let i = 0; i < 9; i++) { const a = i * 0.7; k.rod([x, 0.4, z], [x + Math.cos(a) * 0.42, 1.0 + (i % 3) * 0.32, z + Math.sin(a) * 0.36], 0.07, 0.01, i % 2 ? C.leaf : C.green); }
  }

  const arms: Partial<Record<StationId, Group[]>> = {};
  for (const c of CUBICLES) {
    const n = list.find((s) => s.id === c.id)!.screens.length, bh = backHeight(n);
    k.at = M(c.x, 0, c.back);
    k.box(WIDTH, bh, 0.08, C.panel, 0, bh / 2, -0.01);
    for (const s of [-1, 1]) { k.box(0.08, 1.25, DEPTH, C.panel, s * (WIDTH / 2 - 0.04), 0.625, DEPTH / 2); k.box(0.1, 0.06, DEPTH, C.ink, s * (WIDTH / 2 - 0.04), 1.27, DEPTH / 2, { plain: true }); }
    k.box(WIDTH - 0.2, 0.06, DESK - 0.08, C.wood, 0, 0.73, DESK / 2 + 0.04);
    for (const s of [-1, 1]) k.box(0.06, 0.7, 0.7, C.woodDark, s * (WIDTH / 2 - 0.2), 0.35, 0.5);
    k.box(0.42, 0.2, 0.05, C.ink, MONITOR.x, 0.85, MONITOR.z - 0.05, { plain: true }); k.box(0.5, 0.03, 0.26, C.ink, MONITOR.x, 0.775, MONITOR.z);
    for (const { y, s } of monitors(n)) k.box(SCREEN.w * s + 0.09, SCREEN.h * s + 0.09, 0.06, C.ink, MONITOR.x, y, MONITOR.z);
    if (n > 1) k.box(0.08, 1.4, 0.06, C.ink, MONITOR.x, 1.6, MONITOR.z - 0.06, { plain: true });
    k.box(0.5, 0.025, 0.17, C.ink, -0.62, 0.775, 0.72, { ry: SEAT.turn }); k.box(0.44, 0.012, 0.12, C.paper2, -0.62, 0.793, 0.72, { ry: SEAT.turn, plain: true });
    props(k, c.id);
    const seat = M(c.x + SEAT.x, 0, c.back + SEAT.z, SEAT.turn), look = LOOKS[c.id];
    k.at = seat;
    person(k, look);
    const g = new Group();
    g.applyMatrix4(seat);
    const pair = [forearm(-1, look, paint, line), forearm(1, look, paint, line)];
    g.add(...pair); scene.add(g);
    arms[c.id] = pair;
  }
  k.at = new Matrix4();
  scene.add(k.build(paint, line));
  return arms as Record<StationId, Group[]>;
}

type Fonts = { display: string; label: string; body: string };
type Panel = { ctx: CanvasRenderingContext2D; tex: CanvasTexture; mesh: Mesh; key: string };

function drawScreen(p: Panel, s: Screen, f: Fonts) {
  const { ctx } = p, W = SCREEN.px, light = LIGHT[s.state].color, pad = 40;
  const fit = (t: string, w = W - pad * 2) => clipLines(t, w, 1, (x) => ctx.measureText(x).width)[0] ?? "";
  ctx.fillStyle = "#1B1712"; ctx.fillRect(0, 0, W, SCREEN.py);
  ctx.fillStyle = light; ctx.fillRect(0, 0, W, 104);
  ctx.textBaseline = "middle"; ctx.fillStyle = C.ink; ctx.font = `400 64px ${f.display}`;
  ctx.fillText(fit(s.label.toUpperCase()), pad, 58);
  ctx.fillStyle = light; ctx.font = `700 50px ${f.label}`;
  ctx.fillText(fit(s.words), pad, 152);
  ctx.fillStyle = C.panel; ctx.font = `500 42px ${f.body}`;
  clipLines(screenText(s), W - pad * 2, 4, (x) => ctx.measureText(x).width).forEach((l, i) => ctx.fillText(l, pad, 222 + i * 52));
  ctx.fillStyle = "#8C7A4B"; ctx.fillRect(pad, 446, W - pad * 2, 3);
  ctx.fillStyle = "#E7D7A8"; ctx.font = `600 42px ${f.label}`;
  ctx.fillText(fit(s.last ? `Last run  ${s.last.at}` : "Last run  none finished"), pad, 488);
  ctx.fillText(fit(`Next run  ${s.next}`), pad, 544);
  p.tex.needsUpdate = true;
}
function drawSign(p: Panel, s: Station, f: Fonts) {
  const { ctx } = p, W = 900, H = 190, light = LIGHT[s.state].color;
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.panel; ctx.fillRect(10, 10, W - 20, H - 20);
  ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.fillStyle = C.ink; ctx.font = `400 84px ${f.display}`;
  ctx.fillText(s.name.toUpperCase(), W / 2, 68, W - 50);
  ctx.fillStyle = C.ink; ctx.fillRect(10, 118, W - 20, 62);
  ctx.fillStyle = light; ctx.font = `700 54px ${f.label}`;
  ctx.fillText(s.short.toUpperCase(), W / 2, 151, W - 50);
  p.tex.needsUpdate = true;
}

export type Office = {
  update(list: Station[]): void; goTo(id: StationId): void; overview(): void; dispose(): void;
  /** O2: put on a look and a name; come down to the visitor; push from the thumb pad; one picture per look for the picker. */
  wear(a: Avatar): void; enter(): void; steer(x: number, y: number): void; portraits(): string[];
};
/** Width of the panel that covers the right side of a wide stage (office.module.css). The view shifts left to clear it. */
const PANEL = 420, WIDE = 900;

/** Throws when the browser gives no WebGL canvas: the page then shows the card grid. */
export async function createOffice(host: HTMLElement, first: Station[], me: { avatar: Avatar; desk: StationId | null; enter: boolean }, on: { at(id: StationId | null): void; leave(id: StationId): void; lost(): void }): Promise<Office> {
  const css = getComputedStyle(document.body);
  const fonts: Fonts = { display: css.getPropertyValue("--display"), label: css.getPropertyValue("--label"), body: css.getPropertyValue("--sans") };
  await Promise.all([`400 64px ${fonts.display}`, `700 50px ${fonts.label}`, `600 42px ${fonts.label}`, `500 42px ${fonts.body}`].map((x) => document.fonts.load(x).catch(() => []))); // a font that fails falls back

  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; // nothing that casts a shadow walks about
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);

  const scene = new Scene();
  scene.background = new Color(C.paper2);
  scene.add(new HemisphereLight("#FFF6DC", "#B99C63", 2.1));
  const sun = new DirectionalLight("#FFF1CF", 2.0);
  sun.position.set(-7, 14, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 12, bottom: -12, near: 1, far: 34 });
  scene.add(sun);
  const paint = new MeshLambertMaterial({ vertexColors: true }), line = new LineBasicMaterial({ color: C.ink });
  const arms = buildWorld(first, paint, line, scene);

  const panelOf = (w: number, h: number, px: number, py: number): Panel => {
    const el = document.createElement("canvas"); el.width = px; el.height = py;
    const tex = new CanvasTexture(el); tex.colorSpace = SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map: tex }));
    scene.add(mesh);
    return { ctx: el.getContext("2d")!, tex, mesh, key: "" };
  };
  const halo = document.createElement("canvas"); halo.width = halo.height = 128;
  { const h = halo.getContext("2d")!, g = h.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.55, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); h.fillStyle = g; h.fillRect(0, 0, 128, 128); }
  const haloTex = new CanvasTexture(halo);
  const desks = first.map((s) => {
    const c = cubicle(s.id), bh = backHeight(s.screens.length);
    const sign = panelOf(3.1, 0.655, 900, 190);
    sign.mesh.position.set(c.x, bh + 0.36, c.back + 0.03);
    const back = new Mesh(new PlaneGeometry(3.1, 0.655), new MeshBasicMaterial({ color: C.ink })); // the sign seen from behind
    back.position.set(c.x, bh + 0.36, c.back + 0.02); back.rotation.y = Math.PI; scene.add(back);
    const screens = monitors(s.screens.length).map(({ y, s: k }) => {
      const p = panelOf(SCREEN.w * k, SCREEN.h * k, SCREEN.px, SCREEN.py);
      p.mesh.position.set(c.x + MONITOR.x, y, c.back + MONITOR.z + 0.035);
      const around = new Mesh(new PlaneGeometry(SCREEN.w * k * 1.75, SCREEN.h * k * 2), new MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, side: DoubleSide }));
      around.position.set(c.x + MONITOR.x, y, c.back + 0.06);
      const spill = new Mesh(new PlaneGeometry(2.4, 1.5), new MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: AdditiveBlending })); // light on the desk
      spill.rotation.x = -Math.PI / 2; spill.position.set(c.x + MONITOR.x, 0.768, c.back + 0.62); spill.visible = false;
      scene.add(around, spill);
      return { ...p, around, spill };
    });
    return { id: s.id, sign, screens, hit: new Box3(new Vector3(c.x - WIDTH / 2, 0, c.back), new Vector3(c.x + WIDTH / 2, bh + 0.7, c.back + DEPTH)) };
  });

  let list = first, busy = false;
  const update = (nextList: Station[]) => {
    list = nextList;
    busy = list.some((s) => s.screens.some((x) => x.state === "running"));
    for (const s of list) {
      const d = desks.find((x) => x.id === s.id)!;
      const key = s.state + s.short;
      if (key !== d.sign.key) { d.sign.key = key; drawSign(d.sign, s, fonts); }
      s.screens.forEach((sc, i) => {
        const p = d.screens[i]!, k = JSON.stringify(sc);
        if (k === p.key) return;
        p.key = k; drawScreen(p, sc, fonts);
        const { color, glow } = LIGHT[sc.state];
        p.around.material.color.set(color); p.around.material.opacity = glow; p.around.visible = glow > 0;
        p.spill.material.color.set(color); p.spill.material.opacity = glow * 0.45; p.spill.visible = glow > 0;
      });
      if (!s.screens.some((x) => x.state === "running")) for (const a of arms[s.id]) a.rotation.set(0, 0, 0);
    }
    dirty = true;
  };

  // ---- the visitor
  const spot = new Mesh(new PlaneGeometry(0.95, 0.95), new MeshBasicMaterial({ map: haloTex, color: C.ink, transparent: true, opacity: 0.5, depthWrite: false }));
  spot.rotation.x = -Math.PI / 2;
  const tagEl = document.createElement("canvas"); tagEl.width = 640; tagEl.height = 96;
  const tagTex = new CanvasTexture(tagEl); tagTex.colorSpace = SRGBColorSpace;
  const tag = new Sprite(new SpriteMaterial({ map: tagTex }));
  scene.add(spot, tag);
  let body: ReturnType<typeof walker> | null = null;
  const wear = ({ look, name }: Avatar) => {
    if (body) { scene.remove(body.figure); scrap(body.figure); }
    body = walker(AVATARS.find((a) => a.id === look)!, paint, line);
    body.figure.rotation.order = "YXZ";
    scene.add(body.figure);
    const c = tagEl.getContext("2d")!;
    c.font = `700 60px ${fonts.label}`;
    const w = Math.min(640, c.measureText(name).width + 48);
    c.clearRect(0, 0, 640, 96); c.fillStyle = C.ink; c.fillRect(320 - w / 2, 0, w, 96);
    c.fillStyle = C.panel; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(name, 320, 51, 600);
    tagTex.needsUpdate = true; tag.scale.set(1.5, 0.225, 1); dirty = true;
  };

  const camera = new PerspectiveCamera(50, 1, 0.05, 80);
  let dirty = true, frame = 0, last = 0, width = 1, height = 1;
  let at: StationId | null = null, goal: StationId | null = null, path: Pt[] = [], pace = 0;
  let pos: Pt = ENTRANCE, face = 0, heading = 0, gait = 0, phase = 0;
  let yaw = 0, lift = 0, arm = 3.8, rise = 3.3, shift = 0; // lift: how much higher (lower) the visitor dragged the camera
  let above = me.enter ? 0 : 1, wantAbove = above; // 1 = the whole room from above, 0 = behind the visitor
  const keys = new Set<string>();
  let stick = { x: 0, y: 0 };

  const narrow = () => width / height < 1.3;
  /** The view of the whole room from above the entrance, pulled back until its width fits. */
  const high = () => {
    const a = width / height, back = Math.max(10.2, (narrow() ? 8.3 : 9.7) / (Math.tan((camera.fov * Math.PI) / 360) * a) + 0.5);
    const tilt = narrow() ? 0.92 : 0.56;
    return { p: new Vector3(0, 0.6 + Math.sin(tilt) * back * 1.12, -1.2 + Math.cos(tilt) * back * 1.12), pitch: -tilt };
  };
  const setAt = (id: StationId | null) => { if (id !== at) { at = id; on.at(id); } };
  const near = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)); // b as the angle closest to a
  const mode = () => (above === 1 && wantAbove ? "overview" : above === 0 && !wantAbove ? "walk" : "glide");

  const enter = () => { if (!wantAbove) return; wantAbove = 0; dirty = true; setAt(deskAt(pos, null)); };
  const overview = () => { keys.clear(); path = []; goal = null; setAt(null); wantAbove = 1; dirty = true; };
  const goTo = (id: StationId) => {
    keys.clear(); wantAbove = 0; dirty = true;
    if (at === id) return;
    const to = standAt(id, narrow());
    path = deskAt(pos, null) === id ? [to] : route(pos, to).slice(1);
    const total = path.reduce((sum, p, i) => sum + Math.hypot(p.x - (path[i - 1] ?? pos).x, p.z - (path[i - 1] ?? pos).z), 0);
    pace = Math.max(3.8, total / 3.2); // the longest walk takes about three seconds
    goal = id; setAt(null);
  };
  const moved = (from: Pt) => {
    const d = Math.hypot(pos.x - from.x, pos.z - from.z);
    phase += d * 3.6; dirty = true;
    return d;
  };
  /** On the way to a desk that was picked. */
  function stepRoute(s: number) {
    const from = pos;
    let left = pace * s;
    while (path.length && left > 0) {
      const n = path[0]!, dx = n.x - pos.x, dz = n.z - pos.z, d = Math.hypot(dx, dz);
      if (d > 0.01) heading = Math.atan2(-dx, -dz);
      if (d <= left) { pos = n; path.shift(); left -= d; } else { pos = { x: pos.x + (dx / d) * left, z: pos.z + (dz / d) * left }; left = 0; }
    }
    moved(from);
    if (!path.length) { heading = 0; setAt(goal); goal = null; }
  }
  /** By key or thumb pad. True while the visitor moves. */
  function stepWalk(s: number): boolean {
    const k = (...c: string[]) => (c.some((x) => keys.has(x)) ? 1 : 0);
    const turn = k("ArrowLeft") - k("ArrowRight"), ahead = k("ArrowUp", "KeyW") - k("ArrowDown", "KeyS") + stick.y, side = k("KeyD") - k("KeyA") + stick.x;
    if (!turn && !ahead && !side) return false;
    if (goal) { path = []; goal = null; } // taking over on the way to a desk
    yaw += turn * 1.9 * s; dirty = true;
    if (!ahead && !side) { heading = yaw; return false; }
    const l = Math.max(1, Math.hypot(ahead, side)) / (3.1 * s), f = ahead / l, r = side / l, from = pos;
    const dx = -Math.sin(yaw) * f + Math.cos(yaw) * r, dz = -Math.cos(yaw) * f - Math.sin(yaw) * r;
    heading = Math.atan2(-dx, -dz);
    pos = walk(pos, dx, dz);
    const d = moved(from);
    setAt(deskAt(pos, at));
    return d > 0.001;
  }
  /** Moves a value towards its target and asks for a picture while it does. */
  const ease = (v: number, to: number, k: number, eps = 0.002) => { if (v === to) return v; dirty = true; return Math.abs(to - v) < eps ? to : v + (to - v) * k; };
  function look() {
    const h = high(), u = above * above * (3 - 2 * above);
    const p = new Vector3(pos.x + Math.sin(yaw) * arm, rise + lift, pos.z + Math.cos(yaw) * arm);
    camera.position.copy(p.lerp(h.p, u));
    const pitch = -Math.atan2(rise + lift - 1.2, arm + 1.2);
    camera.rotation.set(pitch + (h.pitch - pitch) * u, near(0, yaw) * (1 - u), 0, "YXZ");
    const b = body!.figure;
    body!.swing(phase, gait); b.position.x = pos.x; b.position.z = pos.z; b.rotation.y = face;
    spot.position.set(pos.x, 0.025, pos.z);
    tag.position.set(pos.x, 2.08, pos.z); tag.visible = !at;
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const real = now - last, ms = Math.min(60, real); last = now;
    const slow = Math.min(300, real) / 1000, k = (rate: number) => 1 - Math.exp(-slow * rate);
    let going = !wantAbove && stepWalk(ms / 1000);
    if (goal) { stepRoute(slow); going = true; yaw = ease(yaw, near(yaw, 0), k(4)); lift = ease(lift, 0, k(4)); }
    if (above !== wantAbove) { above = Math.max(0, Math.min(1, above + (wantAbove ? 1 : -1) * slow * 1.1)); dirty = true; }
    gait = ease(gait, going ? 1 : 0, k(9), 0.01); face = ease(face, near(face, heading), k(12), 0.01);
    // With a partition close behind the visitor there is no room to stand back, so the camera goes up instead.
    const room = boom(pos, yaw, at ? 2.3 : 3.8);
    arm = ease(arm, room, k(5)); rise = ease(rise, (at ? 2.7 : 3.3) + Math.max(0, 2.2 - room) * 1.5, k(5));
    const want = (at ?? goal) && width >= WIDE ? PANEL / 2 : 0;
    if (Math.abs(want - shift) > 0.5) { shift += (want - shift) * Math.min(1, real / 160); dirty = true; } else if (shift !== want) { shift = want; dirty = true; }
    if (busy) {
      const pulse = 0.85 + 0.15 * Math.sin(now / 520);
      for (const s of list) s.screens.forEach((x, i) => {
        if (x.state !== "running") return;
        desks.find((d) => d.id === s.id)!.screens[i]!.around.material.opacity = LIGHT.running.glow * pulse;
        arms[s.id].forEach((a, n) => { a.rotation.x = 0.03 + 0.07 * Math.abs(Math.sin(now / 95 + n * 1.7)); });
      });
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    look();
    camera.setViewOffset(width, height, shift, 0, width, height);
    renderer.render(scene, camera);
    Object.assign(host.dataset, { mode: mode(), desk: at ?? "", gait: gait.toFixed(2), x: pos.x.toFixed(2), z: pos.z.toFixed(2), yaw: yaw.toFixed(2) }); // read by the UAT
  }
  const run = () => { cancelAnimationFrame(frame); if (!document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } };

  // ---- input. Keys are read from the whole page, except inside the panel or a field, so they work after pressing a desk button.
  const WALK = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"];
  const ac = new AbortController(), opt = { signal: ac.signal };
  window.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]")) return;
    if (e.key === "Escape" && !wantAbove) { if (at) on.leave(at); overview(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.("[data-panel], input, textarea, select")) return;
    if (!WALK.includes(e.code)) return;
    e.preventDefault();
    enter();
    keys.add(e.code);
  }, opt);
  window.addEventListener("keyup", (e) => { keys.delete(e.code); }, opt);
  window.addEventListener("blur", () => { keys.clear(); stick = { x: 0, y: 0 }; }, opt);
  document.addEventListener("visibilitychange", () => { keys.clear(); run(); }, opt);

  let drag: { x: number; y: number; moved: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => { if (e.isPrimary && e.button === 0) { drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); } }, opt);
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) };
    if (mode() !== "walk" || drag.moved < 6) return;
    yaw += dx * 0.0045; lift = Math.max(-0.4, Math.min(0.8, lift + dy * 0.008)); dirty = true;
  }, opt);
  canvas.addEventListener("pointercancel", () => { drag = null; }, opt);
  canvas.addEventListener("pointerup", (e) => {
    const tap = drag && drag.moved < 6; drag = null;
    if (!tap) return;
    const r = canvas.getBoundingClientRect(), ray = new Raycaster();
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    const hits = desks.map((d) => ({ d, p: ray.ray.intersectBox(d.hit, new Vector3()) })).filter((h) => h.p);
    hits.sort((a, b) => a.p!.distanceTo(camera.position) - b.p!.distanceTo(camera.position));
    if (hits[0] && hits[0].d.id !== at) goTo(hits[0].d.id);
  }, opt);
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); on.lost(); }, opt);

  const size = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    width = host.clientWidth; height = host.clientHeight;
    renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix();
    dirty = true;
  });
  size.observe(host);

  /** Each look, drawn once by the same renderer. Read back in the same turn, before the browser clears the canvas. */
  const portraits = () => {
    const studio = new Scene(), cam = new PerspectiveCamera(30, 0.8, 0.1, 10);
    studio.background = new Color(C.paper2);
    const light = new DirectionalLight("#FFF1CF", 1.8); light.position.set(-2, 4, -4);
    studio.add(new HemisphereLight("#FFF6DC", "#B99C63", 2.4), light);
    cam.position.set(0.9, 1.35, -3.5); cam.lookAt(0, 0.98, 0);
    const ratio = renderer.getPixelRatio();
    renderer.setPixelRatio(1); renderer.setSize(208, 260, false);
    const out = AVATARS.map((a) => {
      const w = walker(a, paint, line); w.swing(0.6, 0.8); studio.add(w.figure);
      renderer.render(studio, cam);
      studio.remove(w.figure); scrap(w.figure);
      return renderer.domElement.toDataURL("image/png");
    });
    renderer.setPixelRatio(ratio); renderer.setSize(width, height); dirty = true;
    return out;
  };

  wear(me.avatar);
  if (me.desk) { pos = standAt(me.desk, host.clientWidth / Math.max(1, host.clientHeight) < 1.3); arm = 2.3; rise = 2.7; setAt(me.desk); }
  update(first);
  run();
  return {
    update, goTo, overview, wear, enter, portraits,
    steer(x, y) { stick = { x, y }; if (x || y) enter(); },
    dispose() {
      cancelAnimationFrame(frame); ac.abort(); size.disconnect();
      scene.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose();
        for (const x of [m.material].flat()) { (x as MeshBasicMaterial | undefined)?.map?.dispose(); x?.dispose(); }
      });
      sun.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}

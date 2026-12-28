import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, EdgesGeometry,
  Euler, Float32BufferAttribute, Group, HemisphereLight, IcosahedronGeometry, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, RingGeometry, Scene, SphereGeometry, SRGBColorSpace,
  TorusGeometry, Vector2, Vector3, WebGLRenderer, Box3,
} from "three";
import { clipLines, screenText, type DeskState, type Screen, type Station, type StationId } from "@/lib/office";
import { CUBICLES, DEPTH, DESK, ENTRANCE, EYE, FURNITURE, ROOM, WIDTH, cubicle, deskAt, route, standAt, walk, type Pt } from "@/lib/office-room";

/**
 * O1: the 3D office. Everything is built here from boxes, cylinders and canvas text; no model, photo, logo or crest.
 * The still parts are merged into one mesh with vertex colours, so a phone draws the room in a handful of calls.
 * A figure's hands move only while its job is really running. Nothing is drawn while the picture is still.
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

type Look = { skin: string; hair: string; shirt: string; style: "short" | "bun" | "cap" | "long" | "curly" };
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

export type Office = { update(list: Station[]): void; goTo(id: StationId): void; overview(): void; dispose(): void };
/** Width of the panel that covers the right side of a wide stage (office.module.css). The view shifts left to clear it. */
const PANEL = 420, WIDE = 900;

/** Throws when the browser gives no WebGL canvas: the page then shows the card grid. */
export async function createOffice(host: HTMLElement, first: Station[], on: { at(id: StationId | null): void; leave(id: StationId): void; lost(): void }): Promise<Office> {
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
  const camera = new PerspectiveCamera(50, 1, 0.05, 80);
  let dirty = true, frame = 0, last = 0, width = 1, height = 1;
  let mode: "overview" | "glide" | "walk" = "overview";
  let at: StationId | null = null, goal: StationId | null = null;
  let pos: Pt = ENTRANCE, yaw = 0, pitch = 0, shift = 0;
  const keys = new Set<string>();
  type Shot = { p: Vector3; yaw: number; pitch: number };
  let glide: { t: number; ms: number; path: Shot[]; len: number[]; then: "overview" | "walk" } | null = null;

  const narrow = () => width / height < 1.3;
  /** The opening view: the whole room from above the entrance, pulled back until its width fits. */
  const high = (): Shot => {
    const a = width / height, back = Math.max(10.2, (narrow() ? 8.3 : 9.7) / (Math.tan((camera.fov * Math.PI) / 360) * a) + 0.5);
    const tilt = narrow() ? 0.92 : 0.56;
    return { p: new Vector3(0, 0.6 + Math.sin(tilt) * back * 1.12, -1.2 + Math.cos(tilt) * back * 1.12), yaw: 0, pitch: -tilt };
  };
  const deskShot = (id: StationId): Shot => {
    const p = standAt(id, narrow()), two = list.find((s) => s.id === id)!.screens.length > 1;
    return { p: new Vector3(p.x, two ? 1.95 : 1.5, two ? cubicle(id).back + 3.15 : p.z), yaw: 0, pitch: two ? 0 : -0.06 };
  };
  const here = (): Shot => ({ p: camera.position.clone(), yaw, pitch });
  const place = (s: Shot) => { camera.position.copy(s.p); yaw = s.yaw; pitch = s.pitch; pos = { x: s.p.x, z: s.p.z }; };
  const setAt = (id: StationId | null) => { if (id !== at) { at = id; on.at(id); } };
  const near = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)); // b as the angle closest to a

  function start(path: Shot[], then: "overview" | "walk") {
    const len = path.slice(1).map((s, i) => Math.max(0.001, s.p.distanceTo(path[i]!.p)));
    const total = len.reduce((a, b) => a + b, 0);
    glide = { t: 0, ms: Math.min(2600, 700 + total * 130), path, len, then };
    mode = "glide"; dirty = true;
  }
  const goTo = (id: StationId) => {
    keys.clear(); goal = id;
    const end = deskShot(id);
    if (mode !== "walk") { setAt(null); start([here(), end], "walk"); return; } // down from above in one move
    if (at === id) { start([here(), end], "walk"); return; }
    setAt(null);
    const pts = route(pos, { x: end.p.x, z: end.p.z });
    let y = yaw;
    const path = pts.map((p, i): Shot => {
      if (i === pts.length - 1) return { ...end, yaw: near(y, end.yaw) };
      const n = pts[i + 1]!;
      // Backing out of a cubicle keeps the eyes on it; every other leg looks where it goes.
      if (i > 0) y = near(y, Math.atan2(-(n.x - p.x), -(n.z - p.z)) * 0.55);
      return { p: new Vector3(p.x, EYE, p.z), yaw: i ? y : yaw, pitch: i ? -0.05 : pitch };
    });
    path[0]!.p.y = camera.position.y;
    start(path, "walk");
  };
  const overview = () => { keys.clear(); goal = null; setAt(null); start([here(), { ...high(), yaw: near(yaw, 0) }], "overview"); };

  function stepGlide(ms: number) {
    const g = glide!;
    g.t = Math.min(1, g.t + ms / g.ms);
    const e = g.t < 0.5 ? 4 * g.t ** 3 : 1 - (-2 * g.t + 2) ** 3 / 2;
    let left = e * g.len.reduce((a, b) => a + b, 0), i = 0;
    while (i < g.len.length - 1 && left > g.len[i]!) left -= g.len[i++]!;
    const a = g.path[i]!, b = g.path[i + 1]!, u = Math.min(1, left / g.len[i]!), s = u * u * (3 - 2 * u);
    place({ p: a.p.clone().lerp(b.p, u), yaw: a.yaw + (b.yaw - a.yaw) * s, pitch: a.pitch + (b.pitch - a.pitch) * s });
    if (g.t < 1) return;
    glide = null; mode = g.then; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    if (goal) setAt(goal);
    goal = null;
  }
  function stepWalk(s: number) {
    const k = (...c: string[]) => (c.some((x) => keys.has(x)) ? 1 : 0);
    const turn = k("ArrowLeft") - k("ArrowRight"), ahead = k("ArrowUp", "KeyW") - k("ArrowDown", "KeyS"), side = k("KeyD") - k("KeyA");
    if (!turn && !ahead && !side) return;
    yaw += turn * 1.9 * s;
    const l = (Math.hypot(ahead, side) || 1) / (3.1 * s), f = ahead / l, r = side / l;
    pos = walk(pos, -Math.sin(yaw) * f + Math.cos(yaw) * r, -Math.cos(yaw) * f - Math.sin(yaw) * r);
    camera.position.set(pos.x, camera.position.y + (EYE - camera.position.y) * Math.min(1, s * 6), pos.z);
    setAt(deskAt(pos, at));
    dirty = true;
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const real = now - last, ms = Math.min(60, real); last = now;
    if (glide) { stepGlide(Math.min(300, real)); dirty = true; } else if (mode === "walk") stepWalk(ms / 1000);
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
    camera.rotation.set(pitch, yaw, 0, "YXZ");
    camera.setViewOffset(width, height, shift, 0, width, height);
    renderer.render(scene, camera);
    Object.assign(host.dataset, { mode, desk: at ?? "", x: pos.x.toFixed(2), z: pos.z.toFixed(2), yaw: yaw.toFixed(2) }); // read by the UAT
  }
  const run = () => { cancelAnimationFrame(frame); if (!document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } };

  // ---- input. Keys are read from the whole page, except inside the panel or a field, so they work after pressing a desk button.
  const WALK = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"];
  const ac = new AbortController(), opt = { signal: ac.signal };
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && mode === "walk") { if (at) on.leave(at); overview(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.("[data-panel], input, textarea, select")) return;
    if (!WALK.includes(e.code)) return;
    e.preventDefault();
    if (mode === "overview") { start([here(), { p: new Vector3(ENTRANCE.x, EYE, ENTRANCE.z), yaw: 0, pitch: -0.05 }], "walk"); }
    keys.add(e.code);
  }, opt);
  window.addEventListener("keyup", (e) => { keys.delete(e.code); }, opt);
  window.addEventListener("blur", () => keys.clear(), opt);
  document.addEventListener("visibilitychange", () => { keys.clear(); run(); }, opt);

  let drag: { x: number; y: number; moved: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => { if (e.isPrimary && e.button === 0) { drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); } }, opt);
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) };
    if (mode !== "walk" || drag.moved < 6) return;
    yaw += dx * 0.0045; pitch = Math.max(-0.6, Math.min(0.5, pitch + dy * 0.0035)); dirty = true;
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
    if (mode === "overview") place(high()); else if (mode === "walk" && at) place(deskShot(at));
    dirty = true;
  });
  size.observe(host);

  update(first);
  run();
  return {
    update, goTo, overview,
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

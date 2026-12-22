import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// R2: the theme tokens in globals.css. Text pairs must reach 4.5:1 (WCAG AA), control borders 3:1.
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const root = /:root\s*\{([^}]*)\}/.exec(css)![1]!;
const raw = new Map<string, string>();
for (const m of root.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) raw.set(m[1]!, m[2]!.trim());
function token(name: string, depth = 0): string {
  const v = raw.get(name);
  assert.ok(v !== undefined && depth < 8, `token ${name}`);
  const ref = /^var\((--[a-z0-9-]+)\)$/.exec(v!);
  return ref ? token(ref[1]!, depth + 1) : v!;
}
const lum = (hex: string) => {
  assert.match(hex, /^#[0-9a-f]{6}$/i, hex);
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => { const [hi, lo] = [lum(token(a)), lum(token(b))].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };

test("the programme palette is the approved one", () => {
  assert.deepEqual(
    ["--paper", "--panel", "--ink", "--gold-leaf", "--red", "--red-dark", "--muted"].map((t) => token(t).toUpperCase()),
    ["#F3E6C4", "#FFF8E6", "#16130F", "#C9A227", "#B3261E", "#8E1F1F", "#5B4B2A"],
  );
  assert.equal(token("--radius"), "0px");
});

test("text colours reach 4.5:1 on every ground they are used on", () => {
  const grounds = ["--paper", "--panel", "--paper-2"];
  const texts = ["--ink", "--ink-2", "--ink-3", "--muted", "--accent", "--accent-2", "--gain", "--loss", "--amber", "--red", "--red-dark", "--pitch", "--gold", "--text", "--text-2", "--text-3", "--green"];
  for (const g of grounds) for (const t of texts) assert.ok(ratio(t, g) >= 4.5, `${t} on ${g}: ${ratio(t, g).toFixed(2)}`);
  for (const t of ["--on-navy", "--on-navy-2", "--paper", "--panel", "--gold-leaf"]) assert.ok(ratio(t, "--navy") >= 4.5, `${t} on ink: ${ratio(t, "--navy").toFixed(2)}`);
  for (const bg of ["--accent", "--accent-2", "--red"]) assert.ok(ratio("--panel", bg) >= 4.5, `panel text on ${bg}: ${ratio("--panel", bg).toFixed(2)}`);
  assert.ok(ratio("--ink", "--gold-leaf") >= 4.5, "ink on a gold bar");
});

test("gold is decoration: it fails as text on paper and panel, so no text token points at it", () => {
  assert.ok(ratio("--gold-leaf", "--paper") < 4.5 && ratio("--gold-leaf", "--panel") < 4.5);
  for (const t of ["--gold", "--accent", "--pitch", "--amber", "--text", "--text-2", "--text-3", "--ink-3"]) assert.notEqual(token(t).toUpperCase(), "#C9A227", t);
});

test("hairlines and input borders reach 3:1", () => {
  for (const g of ["--paper", "--panel"]) assert.ok(ratio("--rule", g) >= 3, `--rule on ${g}: ${ratio("--rule", g).toFixed(2)}`);
});

test("gold is never a text colour in the stylesheets that use it", () => {
  for (const f of ["../app/globals.css", "../app/masthead.module.css", "../app/collection/collection.module.css", "../app/collection/share.module.css", "../app/card-photo.module.css", "../app/logo.module.css"]) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const rule of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const color = /(?:^|;)\s*color\s*:\s*([^;]+)/.exec(rule[2]!)?.[1] ?? "";
      if (!/gold-leaf|#C9A227/i.test(color)) continue;
      // The one allowed use: the big decorative shirt number, marked aria-hidden in the markup.
      assert.match(rule[1]!, /\.(kit|heroNum|bigNum)\b/, `${f}: gold text in ${rule[1]!.trim()}`);
    }
  }
});

test("reduced motion is honoured and no external font is linked", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(css, /fonts\.googleapis|@import/);
  const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /from "next\/font\/google"/);
  assert.doesNotMatch(layout, /<link/);
});

// R5 site polish
const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");

test("R5: the photo effects are mouse-only and off under reduced motion; the glare is its own layer", () => {
  const photo = read("../app/card-photo.module.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const q = "@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";
  // the query block runs to the first line that closes it; everything else is "outside"
  const start = photo.indexOf(q), end = photo.indexOf("\n}", start) + 2;
  const [outside, inside] = [photo.slice(0, start) + photo.slice(end), photo.slice(start, end)];
  assert.ok(photo.includes(q));
  assert.doesNotMatch(outside, /(?<![-\w])transform\s*:/, "no transform outside the hover + motion query");
  assert.match(inside, /\.frame\[data-loupe\]:hover \.loupe img \{ transform: scale\(2\.5\); \}/);
  assert.match(inside, /rotateX\(var\(--rx\)\) rotateY\(var\(--ry\)\)/);
  assert.match(outside, /\.glare \{[^}]*pointer-events: none;[^}]*mix-blend-mode: overlay;/);
  assert.match(outside, /\.loupe \{[^}]*overflow: hidden;/);
  assert.match(photo, /@starting-style/);
  assert.match(photo, /allow-discrete/);
  assert.match(photo, /touch-action: pan-x pan-y pinch-zoom/);
});

test("R5: red focus ring 2px with a 2px offset; press and motion only when motion is welcome; grain 4 to 6 percent, no pointer events", () => {
  assert.match(css, /:focus-visible \{ outline: 2px solid var\(--red\); outline-offset: 2px; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*button:not\(:disabled\):active[^{]*\{ translate: 0 1px; \}/);
  const grain = /body::before \{([^}]*)\}/.exec(css)![1]!;
  assert.match(grain, /position: fixed/);
  assert.match(grain, /pointer-events: none/);
  const o = Number(/opacity: ([.\d]+)/.exec(grain)![1]);
  assert.ok(o >= 0.04 && o <= 0.06, String(o));
  assert.match(token("--grain"), /^url\("data:image\/svg\+xml,.*feTurbulence/);
  assert.match(css, /\.chip-red \{[^}]*var\(--halftone\)/);
});

test("R5: the drawer enters by @starting-style, and the logo is one colour (currentColor), never gold", () => {
  const c = read("../app/collection/collection.module.css");
  assert.match(c, /@starting-style \{ \.drawer \{/);
  assert.doesNotMatch(c, /@keyframes slide/);
  const logo = read("../app/logo.tsx");
  assert.match(logo, /fill="currentColor"/);
  assert.doesNotMatch(logo + read("../app/logo.module.css"), /gold|#C9A227/i);
  assert.match(logo, /PLACEHOLDER/);
});

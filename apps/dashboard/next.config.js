const fs = require("node:fs");
const path = require("node:path");

// R6: MapLibre's worker ships as its own file and must be served as-is from this origin (the production minifier
// cannot parse it as a bundled asset). Copy it into public/ whenever the config loads (dev and build alike); the copy
// is git-ignored. If it cannot be copied the map fails to start and the Scout page keeps its SVG globe.
try {
  const from = path.join(path.dirname(require.resolve("maplibre-gl/package.json")), "dist", "maplibre-gl-worker.mjs");
  fs.copyFileSync(from, path.join(__dirname, "public", "maplibre-gl-worker.mjs"));
} catch (e) {
  console.warn("maplibre worker not copied; the Scout map will fall back to the globe:", e.message);
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@soccer-card-radar/shared", "@soccer-card-radar/db"],
};

module.exports = nextConfig;

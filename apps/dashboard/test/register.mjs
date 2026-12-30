// Lets `node --test` import the app the way Next.js does: "@/..." paths, the workspace packages, extensionless files.
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const SRC = new URL("../src/", ${JSON.stringify(import.meta.url)}).href;
export async function resolve(s, c, next) {
  if (s === "next/server") return next("next/server.js", c);
  const url = s.startsWith("@/") ? SRC + s.slice(2) : s.startsWith(".") && c.parentURL?.startsWith("file:") ? new URL(s, c.parentURL).href : null;
  if (url && !/\\.[a-z]+$/.test(url) && existsSync(fileURLToPath(url + ".ts"))) return next(url + ".ts", c);
  return next(url ?? s, c);
}`));

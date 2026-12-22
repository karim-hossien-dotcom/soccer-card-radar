/** R5 Open Graph image: where the card photo may be read from. The image fields themselves are squad.ts ogCard. */
export type OgImageSource = { kind: "inline"; src: string } | { kind: "site"; path: string } | { kind: "remote"; url: string } | null;

/** Where the photo may be read from: an inline data: image, a path on this site (/cards/...), or an https address.
 * Anything else (another scheme, a path that climbs out, "//host") = no photo. */
export function ogImageSource(imagePath: string | null | undefined): OgImageSource {
  const p = (imagePath ?? "").trim();
  if (/^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i.test(p)) return { kind: "inline", src: p };
  if (/^\/(?!\/)[A-Za-z0-9._~\-/%]+$/.test(p) && !p.includes("..")) return { kind: "site", path: p };
  if (/^https:\/\/[^\s]+$/i.test(p)) return { kind: "remote", url: p };
  return null;
}

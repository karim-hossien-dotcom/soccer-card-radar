import { ImageResponse } from "next/og";
import { headers } from "next/headers";
import { loadShareCard } from "../../share-load";
import { ogCard } from "@/lib/squad";
import { ogImageSource } from "@/lib/og-card";
import { LOGO_MARK } from "@/lib/logo-mark";

export const dynamic = "force-dynamic";
export const alt = "Futball Kollection share card";
// Not exported as `size` on purpose: Next would then print the width into the share page as a meta tag, and the page
// is checked to hold no "1200" at all (r2.uat.js: a card value must never be in its HTML). The image is still 1200 x 630.
const SIZE = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * R5: the link-preview image of the share card, 1200 x 630: logo, card photo, player, card line, grade.
 * - Data: loadShareCard (the share page's own loader) and ogCard. Nothing else is read, so no price, value, cost,
 *   cert or note can be on it; a sold or unknown card has no image (404); a protected card says "Personal
 *   collection"; the image never invites a buy or trade.
 * - Access: this route is under the login like the share page (src/middleware.ts covers every path not on its OPEN
 *   list; src/lib/site-lock.test.ts). Nothing new is public. A preview fetcher that is not logged in gets the login
 *   redirect, exactly as it does for the page.
 * - Photo: read fail-soft. If it cannot be fetched or does not arrive as PNG, JPEG or GIF, the image is drawn without it.
 */
const PAPER = "#F3E6C4", PANEL = "#FFF8E6", INK = "#16130F", RED = "#B3261E", GOLD = "#C9A227";
const MAX_BYTES = 6_000_000;

async function photoDataUri(imagePath: string | null): Promise<string | null> {
  const src = ogImageSource(imagePath);
  if (!src) return null;
  try {
    if (src.kind === "inline") return /^data:image\/(png|jpeg|gif|svg\+xml)/i.test(src.src) ? src.src : null;
    let url: string;
    if (src.kind === "remote") url = src.url;
    else {
      // A photo on this site (/cards/<id>.webp). The renderer cannot draw WebP, so it is asked for through Next's own
      // image endpoint, which answers JPEG to a client that does not accept WebP. That endpoint is not new and no
      // cookie is sent. The origin is never taken from the request in production.
      const prod = process.env.NODE_ENV === "production";
      const host = !prod ? headers().get("host") : (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) || process.env.VERCEL_URL || null;
      if (!host) return null;
      url = `${prod ? "https" : "http"}://${host}/_next/image?url=${encodeURIComponent(src.path)}&w=640&q=75`;
    }
    const res = await fetch(url, { headers: { accept: "image/jpeg,image/png" }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000) });
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!res.ok || !/^image\/(png|jpeg|gif)$/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 0 && buf.length <= MAX_BYTES ? `data:${type};base64,${buf.toString("base64")}` : null;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: { id: string } }) {
  const og = ogCard(await loadShareCard(params.id).catch(() => null));
  if (!og) return new Response("Not found", { status: 404 });
  const photo = await photoDataUri(og.imagePath);
  const chip = { display: "flex", border: `4px solid ${INK}`, padding: "6px 18px", fontSize: 34, letterSpacing: 2 } as const;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: PAPER, color: INK, border: `10px solid ${INK}`, padding: 44, gap: 48 }}>
        {photo && (
          <div style={{ display: "flex", width: 330, height: 500, background: INK, padding: 14, boxShadow: `14px 14px 0 ${GOLD}`, alignItems: "center", justifyContent: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt="" width={302} height={472} style={{ objectFit: "contain" }} />
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, color: RED }}>
            <svg width="56" height="56" viewBox={LOGO_MARK.viewBox}><path fill={RED} fillRule="evenodd" d={LOGO_MARK.ring} /><path fill={RED} d={LOGO_MARK.ball} /></svg>
            <div style={{ display: "flex", fontSize: 34, letterSpacing: 5 }}>FUTBALL KOLLECTION</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", gap: 18 }}>
            <div style={{ display: "flex", fontSize: og.player.length > 22 ? 58 : 84, lineHeight: 1, textTransform: "uppercase" }}>{og.player}</div>
            <div style={{ display: "flex", fontSize: 28, lineHeight: 1.3 }}>{og.cardLine}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 6 }}>
              <div style={{ ...chip, background: INK, color: PAPER }}>{og.grade}</div>
              {og.serial && <div style={{ ...chip, background: PANEL }}>{og.serial}</div>}
              {og.tag && <div style={{ ...chip, background: RED, borderColor: RED, color: PANEL }}>{og.tag}</div>}
            </div>
          </div>
        </div>
      </div>
    ),
    SIZE,
  );
}

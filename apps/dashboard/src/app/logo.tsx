import { LOGO_MARK } from "@/lib/logo-mark";
import s from "./logo.module.css";

/**
 * R5 logo. PLACEHOLDER until Karim supplies his logo master: no vector file of the Futball Kollection logo exists
 * (only the raster end card of the social kit), so this is a plain redraw of that card's own idea, a ball roundel
 * and the name, in the site's display face. It imitates no club or brand crest. Everything is fill="currentColor", so
 * it takes the colour of the text around it (ink on paper, paper on ink, red on the login).
 * LOGO_MARK (src/lib/logo-mark.ts) is the roundel alone; app/icon.svg, app/apple-icon.png, app/favicon.ico and the Open Graph image use it.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg className={className} viewBox={LOGO_MARK.viewBox} fill="currentColor" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false" data-logo-mark>
      <path fillRule="evenodd" d={LOGO_MARK.ring} />
      <path d={LOGO_MARK.ball} />
    </svg>
  );
}

/** Roundel + wordmark in one inline SVG. Decorative when `label` is not given (the link around it carries the name). */
export default function Logo({ className, label }: { className?: string; label?: string }) {
  return (
    <svg className={`${s.logo} ${className ?? ""}`} viewBox="0 0 334 48" fill="currentColor" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false" data-logo>
      <path fillRule="evenodd" d={LOGO_MARK.ring} />
      <path d={LOGO_MARK.ball} />
      <text className={s.word} x="60" y="38.5" textLength="272" lengthAdjust="spacingAndGlyphs">FUTBALL KOLLECTION</text>
    </svg>
  );
}

/** Loading state: the roundel turning slowly (still under reduced motion), with the words for a screen reader. */
export function LogoLoading({ what }: { what: string }) {
  return (
    <div className={s.loading} role="status" data-logo-loading>
      <LogoMark className={s.spin} />
      <span>Loading {what}…</span>
    </div>
  );
}

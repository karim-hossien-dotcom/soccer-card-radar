# R5 Site polish: photo zoom, logo, icons, link-preview image, team-sheet finish (Karim, Dec 22 2026: "do all let me see")

Status: in progress, built on branch `feat/R5-site-polish` (off main 4495e37), local only. Approval to build: Karim,
Dec 22 2026, in the card chat ("do all let me see" to the twelve-item list), relayed to the builder by the
coordinator. Not checked by the checker, not shipped. No push, merge, deploy, schema change or database write.

Id: R5. The brief called this R4, but `R4-bulk-filter.md` already carries that id; R5 is the next free R number
(branch, UAT script and screenshots follow the id). Size: L (twelve small items). Risk: low to medium. No schema, no
API, no dependency. The parts to look at: the header logo now leads to the Squad, the Squad page moved into a route
group (same URL), and one new route (the link-preview image) that sits under the login.

## Why
Research `research/2026-12-22-webdesign-tricks.md`: a collector wants to inspect a card (corners, centring, serial)
without leaving it, the brand on every page, and numbers that line up like a team sheet.

## Scope (all in apps/dashboard)
- New: `src/app/card-photo.tsx` + `.module.css` (loupe, tilt, glare, full-screen view), `src/app/logo.tsx` +
  `.module.css`, `src/lib/logo-mark.ts`, `src/app/skeleton.tsx`, `loading.tsx` for Squad, Scout, Targets and the
  Grading room, `src/app/icon.svg`, `apple-icon.png`, `favicon.ico`,
  `src/app/collection/[id]/share/opengraph-image.tsx`, `src/lib/photo-zoom.ts`, `sparkline.ts`, `og-card.ts`,
  `uat-delay.ts` (each with a test).
- Changed: `layout.tsx`, `masthead.module.css`, `globals.css`, `collection-view.tsx`, `collection.module.css`,
  `share.module.css`, the share page, `squad.ts` (`ogCard`), login form, grade picker, Scout and Targets styles,
  the four `page.tsx` (one UAT-only line each), `theme.test.ts`, `site-lock.test.ts`.
- Moved: `collection/page.tsx` to `collection/(squad)/page.tsx` with its `loading.tsx`. The URL is unchanged. Reason:
  a loading boundary above the share page would turn its 404 (sold or unknown card) into a 200.
- Not touched: middleware, share loader and whitelist, database, env, API routes, dependencies, cron.

## The twelve items and their acceptance criteria (test in brackets)
1. Loupe. The drawer photo enlarges 2.5x under a mouse pointer and follows it (transform only, one update per frame).
   Mouse only: `hover: hover` and `pointer: fine`. Also on the Grading room tile photos. Targets shows no photo, so
   nothing to add there [photo-zoom.test, theme.test, r5.uat].
2. Full-screen photo on the native `<dialog>`: the photo is a button (click, Enter, tap); Esc, the close button and a
   click outside close it; focus returns to the opener; labelled by its title line; tap or click toggles 1x and 2.5x in
   a scrollable box; pinch zoom allowed. Esc closes the photo first, then the drawer. The Grading room gets a "View
   photo" button, because its tile photo is already the select control [r5.uat].
3. Logo in the header (links to /collection, aria-label), on the login and in the share-card footer. PLACEHOLDER: see
   "Logo" below [r5.uat, theme.test].
4. `icon.svg`, `apple-icon.png` (180), `favicon.ico` (16, 32, 48) from the same roundel [r5.uat].
5. Link-preview image for the share card, 1200 x 630: logo, photo, player, card line, grade, serial. Built from
   `loadShareCard` + `toShareCard` only; sold or unknown card = 404; protected card says "Personal collection"; never
   an invitation to buy or trade; under the login like the share page [og-card.test, site-lock.test, r5.uat].
6. Team sheet: tabular numbers on values, totals, costs, pops and ratings; Squad rows share one set of columns
   (subgrid, wide screens) under a sticky column head; sticky class labels on Scout and tier labels on Targets; the
   Targets "also checked" list shares its columns [r5.uat].
7. Drawer entry by `@starting-style` (plain appear where unsupported), the photo dialog with `allow-discrete`; red
   focus ring 2px, offset 2px; buttons give 1px when pressed [theme.test, r5.uat].
8. The row thumbnail morphs into the drawer photo (`document.startViewTransition`, feature-detected, skipped under
   reduced motion) [r5.uat].
9. Tilt (at most 6 degrees) and one glare layer on the drawer photo and the share card only; never on list rows; off
   under reduced motion and on touch. Own code [photo-zoom.test, theme.test, r5.uat].
10. Paper grain (one fixed layer, static feTurbulence tile, 5%, no pointer events, on the page ground only), halftone
    dots on the red chip and the stale tag, crop marks on the share card [theme.test, r5.uat].
11. Loading skeletons for Squad, Scout, Targets and the Grading room with a logo loading line; written empty states
    (no cards at all, no price records, no raw cards) [r5.uat].
12. Sales sparkline in the drawer: one dot per kept sale behind the value, by date and price; fewer than two = nothing;
    no invented or interpolated point. Squad totals count up once on load (final number under reduced motion and
    without JavaScript) [sparkline.test, photo-zoom.test, r5.uat].
Also: no sideways scroll at 390; no gold text; under reduced motion no zoom, tilt, glare, press or animation;
`pnpm --filter @soccer-card-radar/dashboard test` (261 pass) and `pnpm build` pass; R2 and R3 UAT scripts still
pass unchanged on their own fixtures.

## Logo: a placeholder
No vector logo exists in `social/kit`, `social/r3d` or the repo. The only logo file is the raster end card
`social/r3d/logo.jpg` (a ball roundel above a framed "Futball Kollection"). The site logo is a plain SVG redraw of
that idea (roundel + name in the site's display face), one colour, not a copy of any club or brand crest. It is a
placeholder until Karim supplies the master; swapping it is `src/lib/logo-mark.ts`, `src/app/logo.tsx` and the three
icon files.

## Decisions made while building (tell me if any is wrong)
- The header logo leads to the Squad, as the brief says. It used to lead to the home page (job results), which now
  has no link in the navigation.
- The share card's top-left is the roundel alone (back to the card); the full logo is the footer. The outlined text
  wordmark of R2 is replaced by the logo in both places.
- Under reduced motion the loupe is off too (the full-screen view is the way in).
- Tilt and loupe run together on the drawer photo, as briefed. The photo leans a little while it is zoomed; say if
  tilt should be the share card only.
- Grain is under the panels, rows and photos, so no texture is ever on a card photo.
- The link-preview image uses the built-in face of the image renderer: Anton would need a font file in the repo.
- The link-preview image is under the login, as required. So a link pasted into Instagram or iMessage shows NO
  preview: the fetcher is not logged in. Opening that one image (it holds no price) is a decision for Karim.
- `UAT_DELAY_MS` (never read in production) holds page data back so a loading state can be photographed.
- The share page has no loading state of its own, to keep its 404.

## Findings for the coordinator
- Most Vault photos are 300 px wide (`public/cards/*.webp`; a few are 800). At 2.5x they are soft. No larger
  card-only variant exists (`photoSourceFront` is the seller's whole photo), so "load the larger source" only acts on
  eBay listing photos (`s-l225` to `s-l1600`, Grading room). Sharper zoom needs larger scans stored.
- The image renderer cannot draw WebP, so a Vault photo is fetched for the preview image through Next's own
  `/_next/image` endpoint as JPEG. Works locally; on Vercel the origin comes from `VERCEL_PROJECT_PRODUCTION_URL` /
  `VERCEL_URL` and is unverified until deployed. If it fails the image is drawn without the photo.
- Unverified, older than this ticket: `/_next/image` is outside the middleware matcher, so a card photo may be
  readable through it without the login. Worth a checker look.

## Post-deploy check
1. `/api/health` ok; `/collection` opens; the tab shows the roundel icon.
2. Open a card: hover zooms, a click opens the full-screen photo, Esc returns to the drawer.
3. `/collection/<id>/share/opengraph-image` while logged in: a 1200 x 630 image WITH the card photo (if the photo is
   missing, see the second finding). Logged out: the login redirect. A sold card: 404.
4. Phone: no sideways scroll on Squad, a card, the share card.

## How to run the UAT
Steps at the top of `apps/dashboard/test/uat/r5.uat.js` (fixture: `make-r5-fixture.js`, synthetic, written to a
scratch folder). On this machine the repo's playwright cannot find its browser, so it ran with the global one from
outside the repo; nothing was installed. Result Dec 22 2026: 230 checks pass (1280, 390 with touch, 1280 reduced
motion); `r2.uat.js` 360 and `r3.uat.js` 44 pass unchanged. Screenshots in `docs/backlog/uat/R5/` at 2x: `squad-list`,
`header-logo`, `card-drawer`, `lightbox`, `share-card`, `loading-skeleton` at 1280 and 390; `card-drawer-loupe-1280`,
`lightbox-zoomed-1280`, `loading-skeleton-grading-1280`, `og-image.png`, `og-image-protected.png`. Synthetic data
only; no ledger rows, so no cost on any screenshot; Targets (max bids) is checked but not shot.

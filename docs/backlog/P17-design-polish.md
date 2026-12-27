# P17 Design polish: a 17-point pass over the dashboard

Status: in progress, built on branch `polish/P17-seventeen-points` (off main dd2c03b), local only. Approval to build
and show: Karim, Sat Dec 26 2026, 6:12 PM ET, in the card chat ("If you go full mode to fix all the points show me a
screenshot of the site and command center"), relayed to the builder by the coordinator; the builder did not see the
message itself. That is not "ship". Not checked by the checker, not shipped. No push, merge, deploy, schema change,
database write or env change.

Id: P17. Size: M (styles in many files, little logic). Risk: low. No schema, no API, no dependency, no middleware
change. One part of point 2 is left open for Karim: see "Decision for Karim".

## Why
The Vault and the masthead follow the R2 "Matchday programme" system (paper, ink, square corners, 3px ink borders).
Older modules (Targets, Scout list and panel, Grading room, login, the Radar panels, the Form table) still carry the
previous look: rounded corners, 1px borders, cold blue-grey fills and pastel chips. The 17 points (titles from a reel
by leohartman.ai; the reading of each is ours) are used as the checklist to close that gap. No redesign, no new page
or control, no behaviour change except the two noted below.

## Scope (all in apps/dashboard)
- Tokens: `src/app/globals.css` (soft rule, soft status tints, small-viewport height, button nowrap, reduced motion).
- Modules moved onto the tokens: `login/login.module.css`, `latest-runs.tsx`, `snipe/watch.module.css`,
  `snipe/snipe.module.css` (used by the Form table), `scout/scout.module.css`, `grading/*.module.css`,
  `collection/collection.module.css`, `card-photo.module.css`, `collection/tracker.tsx` (chart tooltip).
- Point 2: `src/app/layout.tsx` (description, Open Graph and Twitter text tags). No image: see below.
- Point 14: `src/lib/watch.ts` (`endsWords`), `src/lib/watch.test.ts`, `snipe/time-left.tsx`.
- New UAT script `test/uat/p17.uat.js`.
- Not touched: middleware and its open list, database, env, dependencies, API routes, the share card and its image, data files, the camera overlay
  colours of the scanner and the border-confirm lines (they are drawn on a live photo, not on paper).

## The 17 points and their acceptance criteria (test in brackets)
1. Fewer alignment lines: panels on a page share one border width, so their contents start on the same line
   (no 1px/3px offsets) [p17.uat: left edges].
2. Meta tags: `/login` carries description, og:title, og:description, og:site_name and twitter:card, brand words
   only; no card, cost or value. Every path but the login stays locked [site-lock.test unchanged, p17.uat].
   The preview image is NOT done (decision below).
3. Motion: only opacity/transform/colour animate; under reduced motion looping animations stop [p17.uat].
4. One hue: no cold blue-grey left in the stylesheets; neutrals come from the paper/ink tokens [p17.uat: grep].
5. Buttons on one line at 360 px [p17.uat].
6. Eased gradients: the "more below" fade, the photo glare and the scanner bars use multi-stop ramps [read].
7. Slashed zeros: tables, serial chips and cert numbers ask for `slashed-zero tabular-nums`. Only Barlow Condensed
   (label type) has the glyph; Barlow and Anton ignore it [p17.uat].
8. Group fades: checked, nothing to change.
9. Highlights: one filled (ink) action per view; competing ones become outline buttons [p17.uat].
10. Design system: radii, borders, fills and sizes in the older modules use the tokens [p17.uat].
11. Focus ring on every control reached by Tab [p17.uat].
12. No sideways page scroll at 360, 390, 768, 1280 [p17.uat].
13. No text under 12px; none under weight 400 [p17.uat].
14. Urgency in words: a target ending today or tomorrow says "Ends today 2:04 PM ET" next to the time left
   [watch.test, p17.uat].
15. Small-viewport units for full-height areas [read].
16. Shadows tinted with the ink of the palette, no cold navy shadow [p17.uat: grep].
17. Hanging quote marks: not applicable (no pull quote in the app).
Also: both unit suites, `pnpm build` and the existing UAT scripts pass.

## Behaviour change (one, small, visible)
- Targets: "38m left" becomes "Ends today 2:04 PM ET, 38m left" when the end is today or tomorrow (Eastern time).

## Decision for Karim (at "ship")
A preview image only works if a link-preview fetcher can read it without logging in, which means adding one path
to the middleware's open list. R7 kept that list closed on purpose and `site-lock.test.ts` has a test named "the open
list did not grow". The builder did not change that guard. It was tried and taken out again: a brand-only image
(logo, name, "A private soccer card collection"; reads no data) at `/opengraph-image`, exact path, with a test that
the share card's image and every other path stay locked. Say "add the preview image" and it goes back in as its own
small commit; say nothing and the site keeps text-only previews.

## Scope creep flagged, not done
- The scanner's camera overlay and the border-confirm lines keep their own colours (cyan, amber, pink on a photo).
- White hover on Vault rows (`#fff`) stays: it is the lightest step of the R2 Vault and is checked by older UAT.
- The command center is a separate app, not part of this ticket.

## Post-deploy check (after "ship")
1. `/api/health` ok. 2. Logged out: `/login` shows the form; its source has og:title and description; `/collection` redirects.
3. Logged in: Targets, Scout, Grading room and Radar have square, ink-bordered panels like the Squad.

## Result (Dec 26 2026, builder)
- Audit before the build: 6 points already fine or not applicable (5, 8, 11, 12, 17; 3 with one gap), 11 fixed.
- Point 7 honestly: only the label face (Barlow Condensed) has a slashed zero, so it shows on serial chips; tables ask
  for it but Barlow draws the same 0. Cert numbers are in Anton, which has none. No font was added.
- Point 2: text tags done; preview image open (decision above).
- Unit: dashboard 288 pass (was 287; 1 new in watch.test), shared 152 pass. `pnpm build`: 5 of 5 tasks.
- `p17.uat.js`: 149 checks pass (7 pages at 360, 390, 768, 1280; Tab walk of every page; reduced motion; the Scout
  season line at 360 and 390, added after the checker found "Avg rating" 4px outside its tile: the label may now wrap).
- Older scripts on this branch: `r7.uat.js` 70 pass; `r6.uat.js` 131 pass (tiles seen); `r5.uat.js` 77 pass, then the
  known stop waiting for `/scout` to go network-idle (same as recorded in R7); `w1.uat.js` 91 pass, 8 fail, all four
  kinds stale since R2/R7 by reading the script (it expects the old menu "Snipe,Dips,Vault,Grading,Scout" and
  mixed-case headings); not re-run on main.
- Screenshots (before, after, two comparisons) are outside the repo and are not committed. Synthetic fixtures only.
- Checker (Dec 26, on 827bc15): one minor fail, the season-line label above; fixed in the next commit.

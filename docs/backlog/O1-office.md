# O1 The Office: a walkable 3D office where each desk shows a job's real status

Status: in progress, built on branch `feat/O1-office` (off main b543e27), local only. Approval to build: relayed to the
builder by the coordinator as given by Karim in the card chat, Mon Dec 28 2026, 12:12 PM ET; the builder did not see
the approval itself. It covers the build on a branch only. No merge, push to main, deploy, schema, database or env change.

Id: O1. Size: M. Risk: low to medium. One new dependency (`three` 0.188.0, MIT, pinned; `@types/three` for types), loaded
only on this route. Reads "JobRun" only.

## Why
Karim: "i also want a virtual world with the agents in cubicals that i walk through and see what they are working on a
screen". Job status exists on Radar home for three jobs, as text. This shows all ten jobs, by department, in one room.

## Scope (all in apps/dashboard)
- New: `src/app/office/` (page, view, 3D scene, styles), `src/lib/office.ts` (stations, states, timetable, next run),
  `src/lib/office-room.ts` (floor plan, walking, routes), their tests, `test/uat/o1.uat.js`, `test/uat/make-o1-fixture.js`.
- Changed: `src/lib/job-runs.ts` (`latestRuns` takes an optional job list; `openCount` on the view), `src/app/page.tsx`
  (its JobRun loader moves to `src/app/load-job-runs.ts` so both pages use one), `src/lib/nav.ts` (one item, "Office"),
  menu lists in `nav.test.ts`, `r2.uat.js`, `r7.uat.js`.
- Not touched: middleware and its open list, database, env, API routes, other pages.

## Stations
| Desk | Jobs |
|---|---|
| Prices | prices, price-audit |
| Players and Scout | players, scout |
| Photos | photos |
| Watchlist | watchlist |
| eBay | ebay-agent |
| Veriswap | veriswap |
| Social | social |
| Front desk | digest |

## Acceptance criteria (test in brackets)
1. `/office` is behind the login and is one menu item [site-lock/middleware tests, nav.test, o1.uat].
2. Eight stations cover the ten job names once each [office.test].
3. One monitor per job. It shows only JobRun data: job, state in words (Running since / Complete / N open / Stalled),
   clipped summary, last run and next run in ET. No row: "No run logged yet". Nobody types at a desk whose job is not
   running [office.test, o1.uat].
4. Running, stalled and "last finished" come from `latestRuns`; there is no second implementation [office.test].
5. Next run comes from `SCHEDULE` in `src/lib/office.ts`, Eastern time, right across both clock changes [office.test].
6. Screen light: green while running, amber with open items, red when stalled, plain otherwise; always also in words.
7. Desktop: arrow keys or WASD walk, drag looks around, a click walks to a desk. Phone: a tap walks to a desk. Eight
   station buttons do the same everywhere. The walker stays in the room and out of the desks [office-room.test, o1.uat].
8. At a desk an HTML panel shows the full summary, open count, report path, times and the Command Center link [o1.uat].
9. Data refreshes every 60 seconds while the tab is visible (`router.refresh()`, as elsewhere in the app). A failed
   refresh keeps the last good data and says so [o1.uat].
10. No WebGL, or reduced motion: the same eight stations as a card grid; no 3D code is downloaded [o1.uat].
11. Buttons and panel work by keyboard with visible focus [o1.uat].
12. Pixel ratio capped at 2, no drawing while hidden or still, everything disposed on leaving; other routes' JS
    unchanged [read, build output].

## Keep in step
`SCHEDULE` copies the timetable in docs/WORKFLOW.md. When a job's time changes, edit both, or the office shows a wrong
"Next run". `office.test.ts` compares the two and fails when they differ.

## Scope creep flagged, not done
Voices, chat with a figure, starting a job from its desk, live logs: the app has no data for them. Radar home is unchanged.

## Post-deploy check (after "ship")
1. `/api/health` ok. 2. Logged out, `/office` goes to the login. 3. Logged in: eight desks, screens match "JobRun".

## Decisions made while building (tell me if any is wrong)
- A desk with two jobs (Prices, Players and Scout) has two monitors, one per job. Its button shows the job that most needs
  a look: stalled, then running, open, complete.
- The page opens on a view of the whole room. The first key press comes down to the entrance; Escape or "Whole office" goes back up.
- Left and right arrows turn, A and D step sideways. Dragging looks around once you are on the floor.
- While a job runs or has stalled, its screen shows the last finished run's text, labelled "Last finished run".
- On a phone the figure is out of view at the desk, so that the monitor is large enough to read.
- Signs and wall frames are plain colour blocks and text: no logo, crest, player or real card.

## Result (Dec 28 2026, builder)
- Unit: dashboard 304 pass (16 new), shared 152 pass. `pnpm build`: 5 of 5 tasks.
- `o1.uat.js`: 82 checks pass (1280 mouse and keys, 390 touch, reduced motion, no WebGL), plus the signed-out check
  against the production build. WebGL ran in software (SwiftShader).
- Bundle: route 3.35 kB, first load 91.3 kB; the 3D code is loaded on demand on this route only. Shared JS stays 87.9 kB.
- Not verified: frame rate on a real phone or graphics card; the live "JobRun" table; the 3D view in the production build
  (fixtures are off there); `r2.uat.js` and `r7.uat.js` were edited for the new menu item but not re-run. Not checked by the checker.

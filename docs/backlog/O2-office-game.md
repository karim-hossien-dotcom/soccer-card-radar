# O2 The Office as a game: walk in as your character, each desk opens its page

Status: built on branch `feat/O2-office-game` (off main 7f8a857), local only, waiting for the checker and Karim's "ship".
Approval to build: relayed by the coordinator as Karim's "build now", Dec 28 2026; the builder did not see it itself.
It covers the build on a branch only: no merge, push to main, deploy, schema, database or env change.

Id: O2. Size: M. Risk: low to medium (the login's landing page changes). No new dependency, table or API.

## Why
Karim: "i almost want it as a game experience where you log in as your character then as you walk to the different desks
you get to see the pages or tabs we have for each".

## Scope (apps/dashboard, plus one row of docs/WORKFLOW.md)
- New: `src/lib/office-game.ts` (looks, name, storage, doors, thumb pad) and its test, `test/uat/o2.uat.js`.
- Changed: `src/app/office/*` (picker, figure, camera, pad), `src/lib/office-room.ts` (camera distance; routes leave the
  bench and shelf first), `src/lib/session.ts` and `src/app/login/page.tsx` (landing), `src/lib/office.ts` (Veriswap times), tests, `o1.uat.js`.
- Not touched: middleware, menu, other pages, database, env.

## Acceptance criteria (test in brackets)
1. Login without a usable `next` lands on /office. A safe `next` wins; an outside one is refused. Signed in, / is still
   Home [session.test, o2.uat LOCK=1].
2. First visit: a picker over the room with six looks and an optional name (default "Coach", at most 20 characters, shown
   as text). Kept in localStorage; works for the visit when storage is blocked. "Change character" later [office-game.test, o2.uat].
3. Third person: the figure walks with moving legs by WASD/arrows, by a desk or its button, or by a touch-only thumb pad;
   it stays out of desks and walls. A key or the pad takes over from an automatic walk [office-room.test, o1.uat, o2.uat].
4. At a desk the panel has one link, also Enter or E: Prices to Squad, Players and Scout to Scout, Watchlist to Targets,
   Photos to Grading room; eBay, Veriswap, Social and Front desk to the Command Center in a new tab [office-game.test, o2.uat].
5. Coming back to /office puts you at the desk you left (sessionStorage) [o2.uat].
6. One hint line for the controls. Reduced motion or no WebGL: the card grid, no picker, no 3D code [o1.uat, o2.uat].
7. Veriswap runs every two hours, 6:23 AM to 10:23 PM ET, in `SCHEDULE` and docs/WORKFLOW.md [office.test].

## Not done (scope)
Points, levels, sounds, other players, saving the character to the database.

## Decisions made while building (tell me if any is wrong)
- Opening the bare site address while signed out goes to the login with `next=/`, a safe target, so that login lands on
  Home, as specified. Only a login without `next` (for example after Log out) lands on the Office. Changing "/" to the Office
  too is one line in `safeNext`.
- `safeNext` also refuses a path with a tab or line break: a browser drops those, so "/<tab>/evil.com" led outside.
- Buttons use the menu's names ("Open Squad", not "Open Prices"). The Command Center link is no longer on the four desks
  that have their own page.
- Escape or "Whole office" goes up to the view of the whole room; the next key comes back down to the figure.
- Behind the front row there is no room for the camera, so it looks from above there.
- "Change character" is hidden while you stand at a desk, so it does not cover the screen.
- With reduced motion the cards carry the same page links.

## Result (Dec 28 2026, builder)
- Unit: dashboard 312 pass, shared 152 pass. `pnpm build` 5 of 5, tsc clean.
- UAT, synthetic data: o2 73 + 8 login checks, o1 83 + 1, r7 5 + 70, r2 358: all pass.
- Bundle: /office 5.49 kB, first load 102 kB (was 91.3 kB: next/link); shared JS stays 87.9 kB; three is still loaded on /office only.
- Not verified: speed on a real phone or graphics card (WebGL ran in software here); the 3D view in a production build
  (fixtures are off there); the live "JobRun" table. Not checked by the checker yet.

## Post-deploy check (after "ship")
1. `/api/health` ok. 2. Log out and in: the Office opens. 3. Pick a character, walk to Prices, press E: Squad opens; back: at Prices.

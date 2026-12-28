# O3 Workers act out their jobs

Status: built on branch `feat/O3-office-workers` (off main 4489055), local only, waiting for the checker and Karim's "ship".
Approval to build: relayed by the coordinator as Karim's choice "Workers act out their jobs", Dec 28 2026; the builder did
not see it itself. It covers one round on a branch: no merge, push, deploy, database or env change.

Id: O3. Size: M. Risk: low (one page, plus the summary text on Home). No new dependency, table or API.

## Why
Karim picked it as the next step for the office game: see at a glance what each job is doing, from the live job data.

## Scope (apps/dashboard)
- New: `src/lib/office-act.ts` (which act, which words, the poses) and its test, `test/uat/o3.uat.js`.
- Changed: `src/app/office/scene.ts` and `office.module.css`, `src/lib/office.ts` (`fresh`: finished within the hour),
  `src/lib/office-room.ts` (where you stand at a desk), `src/lib/job-runs.ts` (`summaryBody`), tests.

## Acceptance criteria (test in brackets)
1. Running: types, leaning in. Open items: turns, hand up, "32 open". Stalled: head on hand, then scratching it, "Stalled".
   Complete: at ease. No run yet: a mug and a look around [office-act.test, o3.uat].
2. A job that finished within the hour (when the page opens) or turns complete while it is open: a short cheer, "Done"
   ("Prices done" at a desk with two jobs) [office-act.test, office.test, o3.uat].
3. Bubbles are plain text and never cover a sign, each other or the monitor of the desk you are at; without room they are
   hidden. The desk buttons carry the same state for screen readers [o3.uat].
4. Stopping at a desk: its worker turns and waves once per visit [o3.uat].
5. The visitor gets up to speed and slows down, with knees, elbows and eased turns. At a desk the sign and the whole monitor
   are in view at 1280 and 390 [o1.uat, o2.uat, screenshots].
6. "Incomplete: 32 items open (WEEKLY). 94 values..." loses the repeated status words and the run tag [job-runs.test, o3.uat].
7. Reduced motion or no WebGL: the card grid, as before [o1.uat, o3.uat].

## Animation source
Poses written in code, on the current figures. The KayKit Adventurers pack 1.0 (Kay Lousberg, CC0 1.0, LICENSE.txt read) was
not used: its clips are for its own fantasy skeleton, in files of 3.6 MB each. Nothing of it is in the repo.

## Not done (scope)
"Needs your yes": JobRun does not record it, so no worker claims it. Sounds, more characters, workers walking about.

## Decisions made while building (tell me if any is wrong)
- A desk with two jobs acts out the one that most needs a look, as its sign already does.
- The thumb pad moved to the right: on the left it covered the worker at every desk.
- On a phone the view of the whole office shows no bubbles: they would cover the signs. The buttons above say the same.
- The room is now always moving, so it is drawn all the time (at most 30 times a second when nobody walks) while the tab is
  visible. Before, it rested when no job was running. This costs some battery.
- The text kept after the status words is not reworded; only an all-capitals run tag such as "(WEEKLY)" goes too. Home's "Latest runs" uses the
  same function and shows these lines too.

## Result (Dec 28 2026, builder)
- Unit: dashboard 317 pass, shared 149 pass. `pnpm build` 5 of 5, tsc clean.
- UAT, synthetic data: o3 53, o1 83 + 1, o2 76 + 9 login checks: all pass.
- Mean frame time, software WebGL, before and after: walking 112.6 and 114.1 ms before, 118.5 after at 1280 (108.4 to 118.5
  over three runs); 34.9 and 40.1 before, 37.1 after at 390. Standing with a job running: 108.4 and 117.7 before, 118.0
  after; 38.4 and 40.1 before, 40.5 after.
- Bundle: /office 5.52 kB, first load 102 kB; three is still loaded on /office only.
- Not verified: speed and battery on a real phone or graphics card; the live "JobRun" table; the 3D view in a production
  build (fixtures are off there); the UAT of other pages. Not checked by the checker yet.

## Post-deploy check (after "ship")
1. `/api/health` ok. 2. /office: each worker matches its button; stop at a desk: a wave. 3. Home "Latest runs" reads well.

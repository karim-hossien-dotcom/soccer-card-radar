"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { screenText, type Screen, type Station, type StationId } from "@/lib/office";
import type { Office } from "./scene";
import s from "./office.module.css";

const COMMAND_CENTER = "https://claude.ai/artifact/XFtBXucN6SsNdsLF7TLc3r";
const REFRESH_MS = 60_000;

function webgl(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch { return false; }
}

/** Closing the panel would drop the keyboard focus: hand it to that desk's button. */
const focusDesk = (id: StationId) => document.querySelector<HTMLElement>(`button[data-station="${id}"]`)?.focus({ preventScroll: true });

/** One job in full: what the monitor says, unclipped. */
function Job({ sc }: { sc: Screen }) {
  const { last } = sc, earlier = sc.state === "running" || sc.state === "stalled";
  return (
    <section className={s.job} data-job={sc.job}>
      <h3>{sc.label}</h3>
      <p className={s.words} data-state={sc.state}>{sc.words}</p>
      {last && (
        <>
          {earlier && <p className={s.earlier}>Last finished run: {last.status}</p>}
          <p className={s.summary}>{last.summary || "No summary logged."}</p>
        </>
      )}
      <dl className={s.facts}>
        {last && <><dt>Open items</dt><dd>{last.openCount}</dd></>}
        <dt>Last run</dt><dd>{last ? <>{last.at}{last.finishedAt ? `, finished ${last.finishedAt}` : ""}</> : "None finished"}</dd>
        <dt>Next run</dt><dd>{sc.next}</dd>
        {last?.reportPath && <><dt>Report</dt><dd>{last.reportPath}</dd></>}
      </dl>
    </section>
  );
}
const Center = () => <a className="btn" href={COMMAND_CENTER} target="_blank" rel="noreferrer">Command Center</a>;

/** No WebGL, or reduced motion: the same desks as cards. */
function Grid({ list }: { list: Station[] }) {
  const [open, setOpen] = useState<StationId | null>(null);
  return (
    <ul className={s.grid} aria-label="Desks" data-office-grid>
      {list.map((d) => (
        <li key={d.id} className={s.card} data-station={d.id}>
          <h2>{d.name}</h2>
          <div id={`desk-${d.id}`} className={s.jobs}>
            {d.screens.map((sc) => open === d.id ? <Job key={sc.job} sc={sc} /> : (
              <section key={sc.job} className={s.job} data-job={sc.job}>
                {d.screens.length > 1 && <h3>{sc.label}</h3>}
                <p className={s.words} data-state={sc.state}>{sc.words}</p>
                {screenText(sc) && <p className={s.clip}>{screenText(sc)}</p>}
                <dl className={s.facts}><dt>Last run</dt><dd>{sc.last?.at ?? "None finished"}</dd><dt>Next run</dt><dd>{sc.next}</dd></dl>
              </section>
            ))}
          </div>
          <div className={s.actions}>
            <button type="button" className="btn" aria-expanded={open === d.id} aria-controls={`desk-${d.id}`} aria-label={`${open === d.id ? "Less" : "More"} about ${d.name}`} onClick={() => setOpen(open === d.id ? null : d.id)}>{open === d.id ? "Less" : "More"}</button>
            {open === d.id && <Center />}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function OfficeView({ list, error, asOf }: { list: Station[] | null; error: string | null; asOf: string }) {
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null), office = useRef<Office | null>(null), good = useRef({ list, asOf });
  const [view, setView] = useState<"wait" | "3d" | "grid">("wait");
  const [at, setAt] = useState<StationId | null>(null);
  if (list) good.current = { list, asOf }; // a failed refresh keeps the last good screens
  const shown = good.current.list;
  const ready = !!shown;

  // Fresh data once a minute while the tab is visible, and at once when it comes back after a longer break.
  useEffect(() => {
    let last = Date.now();
    const go = () => { if (document.visibilityState === "visible" && Date.now() - last >= REFRESH_MS - 500) { last = Date.now(); router.refresh(); } };
    const t = setInterval(go, REFRESH_MS);
    document.addEventListener("visibilitychange", go);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", go); };
  }, [router]);

  useEffect(() => {
    if (!ready) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let live = true;
    const close = () => { office.current?.dispose(); office.current = null; };
    const grid = () => { close(); if (live) { setAt(null); setView("grid"); } };
    const open = async () => {
      if (still.matches || !webgl()) return grid();
      try {
        const { createOffice } = await import("./scene"); // three.js loads here and nowhere else
        if (!live || !host.current) return;
        const o = await createOffice(host.current, good.current.list!, { at: setAt, leave: focusDesk, lost: grid });
        if (!live || still.matches) return o.dispose();
        office.current = o;
        o.update(good.current.list!);
        setView("3d");
      } catch (e) { console.error("office: 3D view failed, showing cards", e); grid(); }
    };
    void open();
    const onMotion = () => { if (still.matches) grid(); };
    still.addEventListener("change", onMotion);
    return () => { live = false; still.removeEventListener("change", onMotion); close(); };
  }, [ready]);

  useEffect(() => { if (list) office.current?.update(list); }, [list]);

  const desk = shown?.find((d) => d.id === at) ?? null;
  const visit = (id: StationId) => {
    office.current?.goTo(id);
    if (window.innerWidth < 900) host.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  return (
    <div>
      {error && <p className="notice" role="status">Couldn&apos;t load job runs: {error}{shown ? ` Showing the screens from ${good.current.asOf}.` : " Trying again in a minute."}</p>}
      {shown && view !== "grid" && (
        <>
          <ul className={s.stations} aria-label="Desks">
            {shown.map((d) => (
              <li key={d.id}>
                <button type="button" data-station={d.id} data-state={d.state} aria-pressed={at === d.id} disabled={view !== "3d"} onClick={() => visit(d.id)}>
                  <span>{d.name}</span><small>{d.short}</small>
                </button>
              </li>
            ))}
          </ul>
          <div className={s.floor}>
            <div ref={host} className={s.stage} data-office-stage role="group" aria-label="3D office. Use the desk buttons, or walk with the arrow keys.">
              {view === "wait" && <p className={s.wait}>Opening the office</p>}
              {view === "3d" && !desk && <p className={s.hint}><span data-for="mouse">Arrow keys or WASD to walk, drag to look around, click a desk to go there</span><span data-for="touch">Tap a desk to walk to it</span></p>}
            </div>
            {desk && (
              <aside className={s.panel} data-panel tabIndex={0} aria-label={`${desk.name} desk`}>
                <h2>{desk.name}</h2>
                <div className={s.jobs}>{desk.screens.map((sc) => <Job key={sc.job} sc={sc} />)}</div>
                <div className={s.actions}><Center /><button type="button" className="btn" onClick={() => { focusDesk(desk.id); office.current?.overview(); }}>Whole office</button></div>
              </aside>
            )}
          </div>
          <p className="sr-only" role="status">{desk ? `At the ${desk.name} desk: ${desk.short}` : ""}</p>
        </>
      )}
      {shown && view === "grid" && <Grid list={shown} />}
      {shown && <p className={s.asof}>Screens as of {good.current.asOf}; they refresh every minute.</p>}
    </div>
  );
}

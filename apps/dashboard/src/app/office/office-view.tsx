"use client";

import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { screenText, type Screen, type Station, type StationId } from "@/lib/office";
import { AVATARS, DEFAULT_AVATAR, DOORS, NAME_MAX, cleanName, loadAvatar, loadDesk, push, saveAvatar, saveDesk, type Avatar, type AvatarId } from "@/lib/office-game";
import type { Office } from "./scene";
import s from "./office.module.css";

const REFRESH_MS = 60_000;
const local = () => window.localStorage, session = () => window.sessionStorage;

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
/** The one thing a desk opens. Enter and E press this same link. */
function Door({ id }: { id: StationId }) {
  const { label, href, outside } = DOORS[id];
  return outside
    ? <a className="btn btn-primary" data-open href={href} target="_blank" rel="noreferrer">Open {label}<span className="sr-only"> (new tab)</span></a>
    : <Link className="btn btn-primary" data-open href={href}>Open {label}</Link>;
}

/** Who are you? A modal over the room; Escape keeps the current character (the default one on a first visit). */
function Picker({ now, pictures, done }: { now: Avatar; pictures: string[]; done: (a: Avatar) => void }) {
  const box = useRef<HTMLDialogElement>(null), pick = useRef(now);
  useEffect(() => { box.current?.showModal(); }, []);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    pick.current = { look: f.get("look") as AvatarId, name: cleanName(f.get("name")) };
    box.current?.close(); // closing, not just unmounting, hands the focus back
  };
  return (
    <dialog ref={box} className={s.picker} aria-labelledby="picker-title" onClose={() => done(pick.current)}>
      <form onSubmit={submit}>
        <h2 id="picker-title">Choose your character</h2>
        <fieldset className={s.looks}>
          <legend className="sr-only">Look</legend>
          {AVATARS.map((a, i) => (
            <label key={a.id}>
              <input type="radio" name="look" value={a.id} defaultChecked={a.id === now.look} className="sr-only" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pictures[i]} width={104} height={130} alt={a.label} />
            </label>
          ))}
        </fieldset>
        <label className={s.name}>Name (optional)<input name="name" maxLength={NAME_MAX} defaultValue={now.name === DEFAULT_AVATAR.name ? "" : now.name} placeholder={DEFAULT_AVATAR.name} autoComplete="off" /></label>
        <button type="submit" className="btn btn-primary">Walk in</button>
      </form>
    </dialog>
  );
}

/** Thumb pad, shown on touch screens only (CSS). The desk buttons do the same for everyone else. */
function Pad({ steer }: { steer: (x: number, y: number) => void }) {
  const [knob, setKnob] = useState<{ x: number; y: number } | null>(null);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = e.currentTarget.getBoundingClientRect();
    const p = push(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, r.width / 2 - 14);
    setKnob(p); steer(p.x, p.y);
  };
  const stop = () => { setKnob(null); steer(0, 0); };
  return (
    <div className={s.pad} data-pad aria-hidden="true" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      <span style={{ transform: `translate(${(knob?.x ?? 0) * 32}px, ${-(knob?.y ?? 0) * 32}px)` }} />
    </div>
  );
}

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
            <Door id={d.id} />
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
  const [avatar, setAvatar] = useState(DEFAULT_AVATAR);
  const [pictures, setPictures] = useState<string[] | null>(null); // the picker is open while there are pictures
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
    const grid = () => { close(); if (live) { setAt(null); setPictures(null); setView("grid"); } };
    const stand = (id: StationId | null) => { if (live) { setAt(id); saveDesk(session, id); } };
    const open = async () => {
      if (still.matches || !webgl()) return grid();
      try {
        const mine = loadAvatar(local);
        const { createOffice } = await import("./scene"); // three.js loads here and nowhere else
        if (!live || !host.current) return;
        const o = await createOffice(host.current, good.current.list!, { avatar: mine ?? DEFAULT_AVATAR, desk: mine && loadDesk(session), enter: !!mine }, { at: stand, leave: focusDesk, lost: grid });
        if (!live || still.matches) return o.dispose();
        office.current = o;
        o.update(good.current.list!);
        if (mine) setAvatar(mine); else setPictures(o.portraits());
        setView("3d");
      } catch (e) { console.error("office: 3D view failed, showing cards", e); grid(); }
    };
    void open();
    const onMotion = () => { if (still.matches) grid(); };
    still.addEventListener("change", onMotion);
    return () => { live = false; still.removeEventListener("change", onMotion); close(); };
  }, [ready]);

  useEffect(() => { if (list) office.current?.update(list); }, [list]);

  // Enter or E opens the desk's page. Enter on any other button or link keeps its own meaning.
  useEffect(() => {
    if (!at) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "Enter" && e.code !== "KeyE") || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      const on = (e.target as Element).closest?.<HTMLElement>("a, button, input, textarea, select");
      if (on && on.dataset.station !== at && (e.key === "Enter" || !/^(A|BUTTON)$/.test(on.tagName))) return;
      const link = document.querySelector<HTMLElement>("[data-panel] [data-open]");
      if (link) { e.preventDefault(); link.click(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at]);

  const chosen = (a: Avatar) => {
    setPictures(null); setAvatar(a); saveAvatar(local, a); office.current?.wear(a);
    office.current?.enter();
  };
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
            <div ref={host} className={s.stage} data-office-stage role="group" aria-label="3D office. Use the desk buttons, or walk with the arrow keys. At a desk, Enter or E opens its page.">
              {view === "wait" && <p className={s.wait}>Opening the office</p>}
              {view === "3d" && !desk && <p className={s.hint}><span data-for="mouse">Arrow keys or WASD to walk, drag to look around, click a desk to go there, Enter or E to open its page</span><span data-for="touch">Walk with the pad, or tap a desk</span></p>}
              {view === "3d" && !desk && <p className={s.me}><b data-me>{avatar.name}</b><button type="button" onClick={() => office.current && setPictures(office.current.portraits())}>Change character</button></p>}
              {view === "3d" && <Pad steer={(x, y) => office.current?.steer(x, y)} />}
            </div>
            {desk && (
              <aside className={s.panel} data-panel tabIndex={0} aria-label={`${desk.name} desk`}>
                <h2>{desk.name}</h2>
                <div className={s.actions}><Door id={desk.id} /><button type="button" className="btn" onClick={() => { focusDesk(desk.id); office.current?.overview(); }}>Whole office</button></div>
                <div className={s.jobs}>{desk.screens.map((sc) => <Job key={sc.job} sc={sc} />)}</div>
              </aside>
            )}
          </div>
          <p className="sr-only" role="status">{desk ? `At the ${desk.name} desk: ${desk.short}. Enter or E opens ${DOORS[desk.id].label}.` : ""}</p>
          {pictures && <Picker now={avatar} pictures={pictures} done={chosen} />}
        </>
      )}
      {shown && view === "grid" && <Grid list={shown} />}
      {shown && <p className={s.asof}>Screens as of {good.current.asOf}; they refresh every minute.</p>}
    </div>
  );
}

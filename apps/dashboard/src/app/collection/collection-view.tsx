"use client";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { CollectionCard, CollectionData } from "./load";
import Tracker from "./tracker";
import CompsPanel from "./comps-panel";
import CardPhoto from "../card-photo";
import s from "./collection.module.css";
import { compLabel, vaultComp } from "@/lib/vault-comp";
import { compEvidence, evidenceLine, rejectedLine, safeUrl, SOURCE_LABEL, type CompSaleRow } from "@/lib/comp-evidence";
import { estTileTag, estDrawerText } from "@/lib/value-est";
import {
  type Scenario, scenarioValue, cardGain, selectionTotals, totalsLabel, missingGradeValue, missingLabel, noGradeValueText, sortKeys, toggleSelection, readStoredSelection, writeStoredSelection,
} from "@/lib/vault-scenario";
import { type ShowFilter, matchesShow, sportCount, isSold } from "@/lib/vault-filter";
import { soldProfit, soldTotals } from "@/lib/vault-sold";
import { serialOf, autoGradeText, popView, boardLines } from "@/lib/squad";
import { postText } from "@/lib/post-queue";
import { countAt } from "@/lib/photo-zoom";
import { salesSparkline } from "@/lib/sparkline";
import { fmtDay, matchdayFor, matchdayView, nowChip, type Matchday, type MatchdayPlayer, type MatchLine } from "@/lib/matchday";

type SortKey = "value" | "gain" | "upside" | "cost" | "date" | "name";

const STATUS_LABEL: Record<string, string> = { graded: "Graded", raw: "Raw", at_grader: "At PSA", sold: "Sold" };
const usd = (n: number | null | undefined, d = 0) =>
  n === null || n === undefined ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: d, minimumFractionDigits: d });
const signed = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}`);
const tone = (n: number | null | undefined) => (n === null || n === undefined ? "" : n >= 0 ? s.pos : s.neg);
const storage = () => { try { return window.sessionStorage; } catch { return null; } };

export default function CollectionView({ cards: allCards, weeks, trends, openId, matchday }: CollectionData & { openId?: string; matchday: Matchday }) {
  // V4: sold cards are out of the collection (counts, totals, players, movers). They are listed only under Show: Sold.
  const owned = useMemo(() => allCards.filter((c) => !isSold(c)), [allCards]);
  const soldCount = allCards.length - owned.length;
  const [scen, setScen] = useState<Scenario>("now");
  // V1: checked cards (by id) add up in the totals. Kept for the tab session; loaded after mount (no hydration mismatch).
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => { setSelected(readStoredSelection(storage())); }, []);
  const changeSel = (next: string[]) => { setSelected(next); writeStoredSelection(storage(), next); };
  const [stat, setStat] = useState<ShowFilter>("all");
  const [player, setPlayer] = useState("");
  const [sort, setSort] = useState<SortKey>("value");
  const [q, setQ] = useState("");
  const cards = stat === "sold" ? allCards : owned;
  const [open, setOpen] = useState<CollectionCard | null>(() => (openId && allCards.find((c) => c.id === openId)) || null);
  const [compsOpen, setCompsOpen] = useState(false);
  // R5: the row thumbnail morphs into the drawer photo (same-document view transition). Only where the browser has it
  // and motion is welcome; everywhere else the drawer simply opens.
  const [morphed, setMorphed] = useState(false);
  const openCard = (c: CollectionCard, thumb: HTMLImageElement | null) => {
    setZoom(null);
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (!thumb || typeof doc.startViewTransition !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setMorphed(false); setOpen(c); return; }
    thumb.style.setProperty("view-transition-name", "card-photo");
    doc.startViewTransition(() => { thumb.style.removeProperty("view-transition-name"); flushSync(() => { setMorphed(true); setOpen(c); }); });
  };
  const [zoom, setZoom] = useState<{ src: string; x: number; y: number } | null>(null);
  // J2: closing drops ?card= (replaceState, no new history entry) so a reload doesn't reopen a closed drawer.
  const closeDrawer = () => {
    setOpen(null);
    const u = new URL(window.location.href);
    if (!u.searchParams.has("card")) return;
    u.searchParams.delete("card");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  };

  const players = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of cards) if (matchesShow(c, stat === "sold" ? "sold" : "all")) counts.set(c.player, (counts.get(c.player) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p);
  }, [cards, stat]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const L = cards.filter(
      (c) =>
        matchesShow(c, stat) &&
        (!player || c.player === player) &&
        (!needle || `${c.item} ${c.cert ?? ""} ${c.player}`.toLowerCase().includes(needle)),
    );
    const key: Record<SortKey, (c: CollectionCard) => number | string> = {
      value: (c) => sortKeys.value(c, scen),
      gain: (c) => sortKeys.gain(c, scen),
      upside: (c) => sortKeys.upside(c, scen),
      cost: (c) => c.cost ?? -1,
      date: (c) => c.dateAdded ?? "",
      name: (c) => c.player,
    };
    return L.sort((a, b) => {
      const ka = key[sort](a), kb = key[sort](b);
      if (sort === "name") return String(ka).localeCompare(String(kb));
      return ka < kb ? 1 : ka > kb ? -1 : 0;
    });
  }, [cards, scen, stat, player, sort, q]);

  // V2b: the top bar totals the filter, or the ticked cards in the filter when any are ticked.
  const totals = useMemo(() => selectionTotals(cards, selected, scen, list), [cards, selected, scen, list]);
  const selSet = useMemo(() => new Set(selected), [selected]);
  // V5: under Show: Sold the top bar and tiles show cost versus sold price.
  const soldView = stat === "sold";
  const sold = useMemo(() => soldTotals(list), [list]);

  useEffect(() => {
    const close = () => setZoom(null);
    window.addEventListener("scroll", close, { passive: true });
    return () => window.removeEventListener("scroll", close);
  }, []);

  // The filter bar is sticky and wraps to several rows on phones: keep the grid's scroll-margin equal to its stuck height
  // so scrolling to the cards leaves the first row (labels included) below the bar.
  const wrapRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = controlsRef.current, wrap = wrapRef.current;
    if (!bar || !wrap || typeof ResizeObserver === "undefined") return;
    const set = () => wrap.style.setProperty("--sticky-h", `${Math.ceil((parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight)}px`);
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    window.addEventListener("resize", set);
    set();
    return () => { ro.disconnect(); window.removeEventListener("resize", set); };
  }, []);

  const movers = useMemo(
    () => owned.flatMap((c) => { const w = trends[c.id]?.wow; return w ? [{ card: c, wow: w }] : []; }),
    [owned, trends],
  );

  const staleCount = useMemo(() => owned.filter((c) => c.stale).length, [owned]);
  const basketballCount = useMemo(() => sportCount(owned, "basketball"), [owned]);

  return (
    <div className={s.wrap} ref={wrapRef}>
      <section className={s.hero} aria-label="Collection totals">
        <div className={s.heroHead}>
          <p className={s.kicker}>The Vault</p>
          <h1>The squad</h1>
          <p>{owned.length} cards. Values from 90-day sales of the exact card; otherwise an older sale adjusted by the player&apos;s index, or an estimate from the raw price.</p>
        </div>
        <div className={s.heroKpis}>
          {soldView ? (<>
            <div className={s.big}>
              <span>Sold for</span>
              <b><CountUp value={sold.soldFor} /></b>
              {sold.missing > 0 && <span className={s.missing} data-missing>{sold.missing} with no sale price recorded</span>}
            </div>
            <div><span>Cost</span><b><CountUp value={sold.cost} /></b></div>
            <div><span>Profit</span><b className={tone(sold.profit)}><CountUp value={sold.profit} signed /></b></div>
          </>) : (<>
          <div className={s.big}>
            <span aria-live="polite">
              {totalsLabel(totals, scen)}
              {(totals.selecting || totals.hidden > 0) && <>{" · "}<button type="button" className={s.reset} onClick={() => changeSel([])}>clear</button></>}
            </span>
            <b><CountUp value={totals.value} /></b>
            {totals.missing > 0 && <span className={s.missing} data-missing>{missingLabel(totals.missing, scen)}</span>}
            {totals.hidden > 0 && <span className={s.selOut}>+{totals.hidden} selected outside this filter</span>}
          </div>
          <div><span>Cost</span><b><CountUp value={totals.cost} /></b></div>
          <div><span>Gain or loss</span><b className={tone(totals.gain)}><CountUp value={totals.gain} signed /></b></div>
          </>)}
          <div><span>Cards in view</span><b>{list.length}</b></div>
        </div>
      </section>
      <Tracker weeks={weeks} movers={movers} />
      <div className={s.due} role="region" aria-label="Comps">
        <span>{staleCount ? `${staleCount} cards have comps older than 14 days.` : "All comps are current."}</span>
        <button className={s.btn} onClick={() => setCompsOpen(true)}>Update comps</button>
      </div>
      <div className={s.controls} ref={controlsRef}>
        <Seg label="Price as" value={scen} onChange={(v) => setScen(v as Scenario)} options={[["now", "Now"], ["10", "PSA 10"], ["9", "PSA 9"], ["8", "PSA 8"]]} />
        <Seg label="Show" value={stat} onChange={(v) => setStat(v as ShowFilter)} options={[["all", "All"], ["graded", "Graded"], ["raw", "Raw"], ["at_grader", "At PSA"], ["stale", `Stale (${staleCount})`], ...(basketballCount ? [["basketball", `Basketball (${basketballCount})`] as [string, string]] : []), ...(soldCount ? [["sold", `Sold (${soldCount})`] as [string, string]] : [])]} />
        <div className={s.row}>
          <select aria-label="Player" value={player} onChange={(e) => setPlayer(e.target.value)}>
            <option value="">All players</option>
            {players.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="value">Value</option>
            <option value="gain">Gain or loss</option>
            <option value="upside">Upside vs now</option>
            <option value="cost">Cost</option>
            <option value="date">Date added (newest)</option>
            <option value="name">Player A–Z</option>
          </select>
          <input type="search" placeholder="Search set, parallel, cert" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {/* R2: the squad sheet. One row per card: shirt number (only when the matchday file has one), photo, name, card
          line, serial chip (only when the card line carries one), grade chip, value. */}
      <section className={s.grid} aria-label="Cards">
        {list.length > 0 && (
          <div className={s.sheetHead} aria-hidden="true" data-sheet-head>
            <span /><span>No.</span><span /><span>Player and card</span><span>Serial and grade</span><span>{soldView ? "Sold for" : scen === "now" ? "Value" : `Value as PSA ${scen}`}</span>
          </div>
        )}
        {list.map((c) => {
          const v = scenarioValue(c, scen);
          const g = soldView ? soldProfit(c) : cardGain(c, scen);
          const on = selSet.has(c.id);
          const kit = matchdayFor(matchday, c.player)?.kitNumber ?? null;
          const serial = serialOf(c.item, c.printRun);
          const auto = autoGradeText(c.autoGrade);
          // V1: the row is a wrapper; the open button and the select checkbox are siblings (no control inside a button).
          return (
            <div key={c.id} className={`${s.tile} ${on ? s.tileOn : ""}`} data-tile>
            <label className={s.pick} title="Select to add up">
              <input type="checkbox" checked={on} onChange={() => changeSel(toggleSelection(selected, c.id))} aria-label={`Select ${c.player}, ${c.item}`} />
            </label>
            <button type="button" className={s.open} onClick={(e) => openCard(c, e.currentTarget.querySelector("img"))} aria-label={`${c.player}, ${c.item}${kit !== null ? `, shirt number now ${kit}` : ""}`}>
              <span className={s.kit} aria-hidden="true" data-kit={kit ?? undefined}>{kit ?? ""}</span>
              <span
                className={s.shot}
                onMouseMove={(e) => {
                  if (!c.imagePath || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
                  setZoom({ src: c.imagePath, x: e.clientX, y: e.clientY });
                }}
                onMouseLeave={() => setZoom(null)}
              >
                {c.imagePath ? <img src={c.imagePath} alt="" loading="lazy" /> : null}
              </span>
              <span className={s.meta}>
                <span className={s.pl}>{c.player}</span>
                <span className={s.labelSet}>{c.item}</span>
                {c.stale && !soldView && <span className={s.staleTag}>stale</span>}
                {trends[c.id]?.wow ? <span className={`${s.sub} ${tone(trends[c.id].wow)}`}>{signed(trends[c.id].wow)} this week</span> : null}
                {sort === "date" && <span className={s.sub}>Added {c.dateAdded ?? "date unknown"}</span>}
                {c.status === "raw" && c.decision && <span className={s.sub}>{c.decision}</span>}
              </span>
              <span className={s.chips}>
                {serial && <span className="chip" data-serial>{serial}</span>}
                <span className="chip chip-ink" data-status={c.status}>{c.gradeLabel}{auto ? ` · Auto ${auto}` : ""}</span>
              </span>
              <span className={s.nums}>
                <span className={s.val}>{soldView ? <>{usd(c.soldFor)}<small>cost {usd(c.cost ?? 0)}</small></> : scen !== "now" && missingGradeValue(c, scen) ? <small data-missing>{noGradeValueText(scen)}</small> : usd(v)}{scen === "now" && c.valueEst ? <small>{estTileTag(c.valueEst)}</small> : null}</span>
                <span className={`${s.gainLine} ${tone(g)}`}>{signed(g)}</span>
              </span>
            </button>
            </div>
          );
        })}
        {list.length === 0 && <div className={s.empty} data-empty>{cards.length === 0 ? "No cards in the Vault yet. Cards appear here once the prices job has added them." : "No cards match these filters. Clear the search or pick All."}</div>}
      </section>

      {zoom && <Zoom {...zoom} />}
      {compsOpen && <CompsPanel cards={cards} inView={list} onClose={() => setCompsOpen(false)} />}
      {open && <Drawer key={open.id} card={open} morphed={morphed} series={trends[open.id]?.series ?? []} md={matchdayFor(matchday, open.player)} mdUpdated={matchday.updated} onClose={closeDrawer} />}
    </div>
  );
}

/** Totals count up once when the page opens (from zero) and again when a filter changes them, so a switch reads as
 * movement, not a jump. Server-rendered and reduced-motion output is the final number. */
function CountUp({ value, signed: sg = false }: { value: number; signed?: boolean }) {
  const [shown, setShown] = useState(value);
  const from = useRef<number | null>(null); // null = first run: count from zero
  useLayoutEffect(() => {
    const a = from.current ?? 0, b = value, dur = from.current === null ? 900 : 650;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || a === b) { setShown(b); from.current = b; return; }
    const start = performance.now();
    setShown(a);
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / dur);
      setShown(countAt(a, b, k));
      if (k < 1) raf = requestAnimationFrame(step); else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = b; };
  }, [value]);
  return <span className={s.count} data-count>{sg ? signed(Math.round(shown)) : usd(shown)}</span>;
}

function Seg({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className={s.seg} role="group" aria-label={label}>
      <span className={s.lbl}>{label}</span>
      {options.map(([v, t]) => (
        <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{t}</button>
      ))}
    </div>
  );
}

function Zoom({ src, x, y }: { src: string; x: number; y: number }) {
  const W = 300, H = 420, pad = 16;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const left = x + pad + W > vw ? Math.max(pad, x - pad - W) : x + pad;
  const top = Math.min(Math.max(pad, y - H / 2), vh - H - pad);
  return (
    <div className={s.zoom} style={{ left, top, width: W, height: H }} aria-hidden>
      <img src={src} alt="" />
    </div>
  );
}

function Drawer({ card: c, morphed, series, md, mdUpdated, onClose }: { card: CollectionCard; morphed: boolean; series: { week: string; value: number }[]; md: MatchdayPlayer | null; mdUpdated: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const salesRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Esc closes the drawer, unless the full-screen photo is open: then Esc belongs to that <dialog>.
    const k = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && onClose();
    window.addEventListener("keydown", k);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const sales = useCompSales(c.id);
  const showScen = c.status === "raw" || c.status === "at_grader";
  // R2: every block below is built from data the card already has; a block with no data is not rendered.
  const auto = autoGradeText(c.autoGrade);
  const serial = serialOf(c.item, c.printRun);
  const nowComp = vaultComp(c.comps, c.compGrade);
  const rare = popView(c.pop, c.isAuto);
  const match = matchdayView(md, mdUpdated);
  const board = boardLines(c);
  const chip = nowChip(md); // the big number is decoration (aria-hidden): this chip is its text
  return (
    <div className={s.backdrop} onClick={onClose}>
      <div className={s.drawer} data-morphed={morphed ? "" : undefined} role="dialog" aria-modal aria-label={c.item} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <button className={s.close} onClick={onClose} aria-label="Close">×</button>
        {c.imagePath && (
          <div className={s.dimg}>
            <CardPhoto src={c.imagePath} alt={c.item} title={`${c.player}: ${c.item}`} tilt vtName="card-photo" />
          </div>
        )}
        <div className={s.dhead} data-has-kit={md?.kitNumber != null ? "" : undefined}>
          {md?.kitNumber != null && <div className={s.heroNum} aria-hidden="true" data-kit={md.kitNumber}>{md.kitNumber}</div>}
          {chip && <div className={s.chips}><span className="chip" data-club>{chip}</span></div>}
          <h2>{c.player}</h2>
          <p className={s.full}>{c.item}</p>
        </div>
        <dl className={s.strip} data-strip>
          {serial && <div><dt>Serial</dt><dd>{serial}</dd></div>}
          <div><dt>Card grade</dt><dd>{c.gradeLabel}</dd></div>
          {auto && <div><dt>Autograph</dt><dd>{auto}</dd></div>}
          {c.cert && <div><dt>Cert</dt><dd className={s.cert}>{c.cert}</dd></div>}
        </dl>
        <div className={s.valueRow}>
          <div data-value>
            <div className={s.cellLbl}>Value</div>
            <div className={s.bigVal}>{usd(c.valueNow, 2)}</div>
            {c.valueEst && <div className={s.valSrc}>{estDrawerText(c.valueNow, c.valueEst)}</div>}
            <div className={`${s.valSrc} ${c.stale ? s.warn : ""}`}>{c.compAsOf ? `${nowComp ? `${compLabel(nowComp)} · ` : ""}${c.compGrade} comp, ${fmtDay(c.compAsOf)}${c.stale ? " (stale)" : ""}` : "no comp yet"}</div>
          </div>
          <div className={s.actions}>
            {c.status !== "sold" && <a className="btn btn-primary" href={`/collection/${encodeURIComponent(c.id)}/share`}>Share this card</a>}
            <button type="button" className="btn" onClick={() => salesRef.current?.scrollIntoView({ block: "start" })}>See the sales</button>
          </div>
        </div>
        {rare && (
          <article className={s.block} data-block="rare">
            <h3>How rare</h3>
            <p>{rare.sentence}</p>
            {rare.segments.length > 0 && (
              <div className={s.bar} role="img" aria-label={rare.barLabel}>
                {rare.segments.map((g) => <div key={g.key} data-seg={g.key} style={{ flexGrow: g.count }}><span>{g.label}</span></div>)}
              </div>
            )}
            <p className={s.cap}>{rare.caption}</p>
          </article>
        )}
        {match && (
          <article className={s.block} data-block="matchday">
            <h3>Matchday</h3>
            <div className={s.matches}>
              {match.last && <Match line={match.last} />}
              {match.next && <Match line={match.next} next />}
            </div>
            {match.status && <p><span className={s.cellLbl}>Status</span> {match.status}</p>}
            {match.caption && <p className={s.cap}>{match.caption}</p>}
          </article>
        )}
        {(board.length > 0 || c.posts.length > 0) && (
          <article className={`${s.block} ${s.board}`} data-block="board">
            <h3>On the board</h3>
            <ul>
              {board.map((b, i) => <li key={i}>{b.label}{b.ref && <>{" · "}{b.href ? <a href={b.href} target="_blank" rel="noopener noreferrer">{b.ref}</a> : b.ref}</>}</li>)}
              {c.posts.map((l) => <li key={l.id} className={s.post} data-post={l.status}><span>{postText(l)}</span> <span className="chip" data-chip>{l.chip}</span></li>)}
            </ul>
          </article>
        )}
        <table className={s.tbl}><tbody>
          {c.qty > 1 && <tr><td>Quantity</td><td>{c.qty}</td></tr>}
          {c.submissionId && <tr><td>PSA order</td><td>{c.submissionId}</td></tr>}
          <tr><td>Status</td><td>{STATUS_LABEL[c.status]}</td></tr>
          <tr><td>Date added</td><td>{c.dateAdded ?? "—"}</td></tr>
          <tr><td>Cost basis</td><td>{usd(c.cost, 2)}</td></tr>
          {c.status === "sold" && <tr><td>Sold for</td><td>{usd(c.soldFor, 2)}</td></tr>}
          {c.status === "sold" && <tr><td>Profit</td><td className={tone(soldProfit(c))}>{soldProfit(c) !== null ? signed(soldProfit(c)!) : "—"}</td></tr>}
          <tr><td>Gain or loss now</td><td className={tone(c.valueNow !== null && c.cost !== null ? c.valueNow - c.cost : null)}>{c.valueNow !== null && c.cost !== null ? signed(c.valueNow - c.cost) : "—"}</td></tr>
        </tbody></table>
        <SalesSpark comp={nowComp} sales={sales} />
        {series.length >= 2 && <Spark series={series} />}
        {showScen && (
          <table className={s.tbl}>
            <thead><tr><th>If graded</th><th>Value</th><th>Net vs cost{c.status === "raw" ? " + fee" : ""}</th></tr></thead>
            <tbody>
              <tr><td>PSA 10</td><td>{usd(c.psa10)}</td><td className={tone(c.net10)}>{signed(c.net10)}</td></tr>
              <tr><td>PSA 9</td><td>{usd(c.psa9)}</td><td className={tone(c.net9)}>{signed(c.net9)}</td></tr>
              <tr><td>PSA 8</td><td>{usd(c.psa8)}</td><td className={tone(c.net8)}>{signed(c.net8)}</td></tr>
            </tbody>
          </table>
        )}
        {c.decision && <div className={s.dec}>{c.decision}</div>}
        {c.maxBid !== null && showScen && (
          <p className={s.note}>Snipe max bid for another copy: {usd(c.maxBid, 2)} (expected value if graded, after selling and grading fees, ÷ your target multiple, capped at a share of the raw price). This is the Vault&apos;s own number; the Snipe tab&apos;s watchlist max follows a different rule.</p>
        )}
        <h3 ref={salesRef}>Price records</h3>
        <table className={`${s.tbl} ${s.records}`}><tbody>
          {c.comps.length === 0 && <tr><td className={s.muted} data-empty>No price records yet. The prices job adds them on its next run.</td></tr>}
          {c.comps.map((p, i) => (
            <Fragment key={i}>
              <tr><td>{p.grade}</td><td>{usd(p.price, 2)}</td><td className={s.muted}>{compLabel(p)}</td><td className={s.muted}>{p.asOf}</td></tr>
              {vaultComp(c.comps, p.grade) === p && <tr className={s.evRow}><td colSpan={4}><Evidence comp={p} sales={sales} /></td></tr>}
            </Fragment>
          ))}
        </tbody></table>
        {c.ledger.length > 0 && (<>
          <h3>Ledger</h3>
          <table className={s.tbl}><tbody>
            {c.ledger.map((l, i) => <tr key={i}><td>{l.kind.replace("_", " ")}</td><td>{usd(l.amount, 2)}</td><td className={s.muted}>{l.source}</td><td className={s.muted}>{l.occurredOn ?? ""}</td></tr>)}
          </tbody></table>
        </>)}
        {c.notes && <p className={s.note}>{c.notes}</p>}
      </div>
    </div>
  );
}

function Match({ line, next = false }: { line: MatchLine; next?: boolean }) {
  return (
    <div className={s.match} data-match={next ? "next" : "last"}>
      <div>
        <div className={`${s.cellLbl} ${next ? s.nextLbl : ""}`}>{line.label}</div>
        <div className={s.fixture}>{line.fixture}</div>
        {line.detail && <div className={s.cap}>{line.detail}</div>}
      </div>
      {line.right && <div className={s.matchNum}>{line.right}</div>}
    </div>
  );
}

type SalesState = CompSaleRow[] | "loading" | "error";

/** V3a: the card's CompSale rows, fetched when the drawer opens. */
function useCompSales(cardId: string): SalesState {
  const [state, setState] = useState<SalesState>("loading");
  useEffect(() => {
    let live = true;
    setState("loading");
    fetch(`/api/comps?cardId=${encodeURIComponent(cardId)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((rows: CompSaleRow[]) => live && setState(Array.isArray(rows) ? rows : "error"))
      .catch(() => live && setState("error"));
    return () => { live = false; };
  }, [cardId]);
  return state;
}

/** V3a: evidence under the comp the value uses (vaultComp): n / range / sources, kept list, rejected counts, or amber. */
function Evidence({ comp, sales }: { comp: CollectionCard["comps"][number]; sales: SalesState }) {
  if (sales === "loading") return <span className={s.muted}>loading sales…</span>;
  if (sales === "error") return <span className={s.muted}>sales not loaded</span>;
  const e = compEvidence(comp, sales);
  const rej = rejectedLine(e.rejected);
  if (e.kind === "none") {
    return <div className={s.ev}><span className={s.amber} data-evidence="none">{e.text}</span>{rej && <span className={s.muted}>{rej}</span>}</div>;
  }
  return (
    <div className={s.ev} data-evidence="sales">
      <span className={s.evLine}>{evidenceLine(e)}</span>
      <details>
        <summary>{e.n} {e.n === 1 ? "sale" : "sales"}</summary>
        <ul className={s.evList}>
          {e.kept.map((k, i) => {
            const href = safeUrl(k.url);
            return (
              <li key={i}>
                <span className={s.muted}>{k.date}</span> <b>{usd(k.price, 2)}</b>{" "}
                {href ? <a href={href} target="_blank" rel="noopener noreferrer">{k.title}</a> : <span>{k.title}</span>}{" "}
                <span className={s.muted}>{SOURCE_LABEL[k.source] ?? k.source}</span>
              </li>
            );
          })}
        </ul>
      </details>
      {rej && <span className={s.muted}>{rej}</span>}
    </div>
  );
}

function Spark({ series }: { series: { week: string; value: number }[] }) {
  const W = 300, H = 56, P = 6;
  const vals = series.map((p) => p.value);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const pts = series.map((p, i) => [P + (i * (W - 2 * P)) / (series.length - 1), H - P - ((p.value - lo) * (H - 2 * P)) / span]);
  const first = vals[0], last = vals[vals.length - 1];
  return (
    <figure className={s.spark}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} role="img" aria-label={`Value over ${series.length} weeks: ${usd(first)} to ${usd(last)}`}>
        <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--pitch)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="4" fill="var(--pitch)" stroke="var(--chalk)" strokeWidth="2" />
      </svg>
      <figcaption className={s.muted}>{series.length} weeks: {usd(first)} → {usd(last)} ({signed(last - first)})</figcaption>
    </figure>
  );
}

/** R5: the kept sales behind the value, one dot per real sale by date and price. Fewer than two sales: nothing. */
function SalesSpark({ comp, sales }: { comp: CollectionCard["comps"][number] | null | undefined; sales: SalesState }) {
  if (!comp || typeof sales === "string") return null;
  const e = compEvidence(comp, sales);
  const sp = e.kind === "sales" ? salesSparkline(e.kept) : null;
  if (!sp) return null;
  const W = 300, H = 56;
  const end = sp.points[sp.points.length - 1]!;
  return (
    <figure className={s.spark} data-sales-spark>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} role="img" aria-label={`${sp.n} sales, ${fmtDay(sp.from)} to ${fmtDay(sp.to)}: ${usd(sp.first, 2)} to ${usd(sp.last, 2)}`}>
        <polyline points={sp.points.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {sp.points.map((p, i) => <line key={i} x1={p[0]} y1={p[1]} x2={p[0]} y2={p[1]} stroke={p === end ? "var(--red)" : "var(--ink)"} strokeWidth={p === end ? 9 : 6} strokeLinecap="round" vectorEffect="non-scaling-stroke" data-sale />)}
      </svg>
      <figcaption className={s.muted}>{sp.n} sales behind this value, {fmtDay(sp.from)} to {fmtDay(sp.to)}: {usd(sp.first, 2)} first, {usd(sp.last, 2)} latest. Each dot is one sale.</figcaption>
    </figure>
  );
}

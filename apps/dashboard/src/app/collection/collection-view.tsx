"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CollectionCard, CollectionData } from "./load";
import Tracker from "./tracker";
import CompsPanel from "./comps-panel";
import s from "./collection.module.css";
import { snipeHref, prefillFromComps } from "@/lib/grading";
import { compLabel, vaultComp } from "@/lib/vault-comp";
import { compEvidence, evidenceLine, rejectedLine, safeUrl, SOURCE_LABEL, type CompSaleRow } from "@/lib/comp-evidence";
import { estTileTag, estDrawerText } from "@/lib/value-est";
import {
  type Scenario, scenarioValue, cardGain, selectionTotals, totalsLabel, toggleSelection, readStoredSelection, writeStoredSelection,
} from "@/lib/vault-scenario";
import { type ShowFilter, matchesShow, sportCount } from "@/lib/vault-filter";
import {
  type BulkRow, type BulkFilter, type BulkSortKey, BULK_FILTERS, EBAY_LABEL, bulkMatches, bulkTotals, bulkCardText, sortBulk, ebayHref, lineValue,
} from "@/lib/bulk";

type SortKey = "value" | "gain" | "upside" | "cost" | "date" | "name";

const STATUS_LABEL: Record<string, string> = { graded: "Graded", raw: "Raw", at_grader: "At PSA", sold: "Sold" };
const usd = (n: number | null | undefined, d = 0) =>
  n === null || n === undefined ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: d, minimumFractionDigits: d });
const signed = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}`);
const tone = (n: number | null | undefined) => (n === null || n === undefined ? "" : n >= 0 ? s.pos : s.neg);
const storage = () => { try { return window.sessionStorage; } catch { return null; } };

export default function CollectionView({ cards, weeks, trends, openId, bulk = null }: CollectionData & { openId?: string; bulk?: BulkRow[] | null }) {
  const [scen, setScen] = useState<Scenario>("now");
  // V1: checked cards (by id) add up in the totals. Kept for the tab session; loaded after mount (no hydration mismatch).
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => { setSelected(readStoredSelection(storage())); }, []);
  const changeSel = (next: string[]) => { setSelected(next); writeStoredSelection(storage(), next); };
  const [stat, setStat] = useState<ShowFilter>("all");
  const [player, setPlayer] = useState("");
  const [sort, setSort] = useState<SortKey>("value");
  const [q, setQ] = useState("");
  // R4: Bulk list state (filter chips, column sort, rows moved to the Vault in this session).
  const [bulkFilter, setBulkFilter] = useState<BulkFilter>("all");
  const [bulkSort, setBulkSort] = useState<{ key: BulkSortKey; dir: "asc" | "desc" }>({ key: "collx", dir: "desc" });
  const [moved, setMoved] = useState<string[]>([]);
  const [open, setOpen] = useState<CollectionCard | null>(() => (openId && cards.find((c) => c.id === openId)) || null);
  const [compsOpen, setCompsOpen] = useState(false);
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
    for (const c of cards) counts.set(c.player, (counts.get(c.player) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p);
  }, [cards]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const L = cards.filter(
      (c) =>
        matchesShow(c, stat) &&
        (!player || c.player === player) &&
        (!needle || `${c.item} ${c.cert ?? ""} ${c.player}`.toLowerCase().includes(needle)),
    );
    const key: Record<SortKey, (c: CollectionCard) => number | string> = {
      value: (c) => scenarioValue(c, scen) ?? -1,
      gain: (c) => cardGain(c, scen) ?? -1e9,
      upside: (c) => (scenarioValue(c, scen) ?? 0) - (c.valueNow ?? 0),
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
    () => cards.flatMap((c) => { const w = trends[c.id]?.wow; return w ? [{ card: c, wow: w }] : []; }),
    [cards, trends],
  );

  const staleCount = useMemo(() => cards.filter((c) => c.stale).length, [cards]);
  const isBulk = stat === "bulk";
  const bulkLeft = useMemo(() => (bulk ?? []).filter((r) => !r.promotedCardId && !moved.includes(r.id)), [bulk, moved]);
  const bulkCount = useMemo(() => bulkTotals(bulkLeft).cards, [bulkLeft]);
  const bulkList = useMemo(
    () => sortBulk(bulkLeft.filter((r) => bulkMatches(r, bulkFilter, q)), bulkSort.key, bulkSort.dir),
    [bulkLeft, bulkFilter, q, bulkSort],
  );
  const bulkSum = useMemo(() => bulkTotals(bulkList), [bulkList]);
  const sortBy = (key: BulkSortKey) =>
    setBulkSort((cur) => (cur.key === key ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "card" || key === "notes" ? "asc" : "desc" }));
  const basketballCount = useMemo(() => sportCount(cards, "basketball"), [cards]);

  return (
    <div className={s.wrap} ref={wrapRef}>
      <section className={s.hero} aria-label="Collection totals">
        <div className={s.heroHead}>
          <h1>Vault</h1>
          <p>{cards.length} cards. Values from 90-day sales, else Card Ladder.</p>
        </div>
        {isBulk ? (
          <div className={s.heroKpis}>
            <div className={s.big}>
              <span aria-live="polite">{bulkSum.cards.toLocaleString("en-US")} cards · CollX value</span>
              <b>{usd(bulkSum.value, 2)}</b>
            </div>
            <div><span>Rows in view</span><b>{bulkList.length}</b></div>
          </div>
        ) : (
        <div className={s.heroKpis}>
          <div className={s.big}>
            <span aria-live="polite">
              {totalsLabel(totals, scen)}
              {(totals.selecting || totals.hidden > 0) && <>{" · "}<button type="button" className={s.reset} onClick={() => changeSel([])}>clear</button></>}
            </span>
            <b><CountUp value={totals.value} /></b>
            {totals.hidden > 0 && <span className={s.selOut}>+{totals.hidden} selected outside this filter</span>}
          </div>
          <div><span>Cost</span><b><CountUp value={totals.cost} /></b></div>
          <div><span>Gain or loss</span><b className={tone(totals.gain)}><CountUp value={totals.gain} signed /></b></div>
          <div><span>Cards in view</span><b>{list.length}</b></div>
        </div>
        )}
      </section>
      <Tracker weeks={weeks} movers={movers} />
      <div className={s.due} role="region" aria-label="Comps">
        <span>{staleCount ? `${staleCount} cards have comps older than 14 days.` : "All comps are current."}</span>
        <button className={s.btn} onClick={() => setCompsOpen(true)}>Update comps</button>
      </div>
      <div className={s.controls} ref={controlsRef}>
        {!isBulk && <Seg label="Price as" value={scen} onChange={(v) => setScen(v as Scenario)} options={[["now", "Now"], ["10", "PSA 10"], ["9", "PSA 9"], ["8", "PSA 8"]]} />}
        <Seg label="Show" value={stat} onChange={(v) => setStat(v as ShowFilter)} options={[["all", "All"], ["graded", "Graded"], ["raw", "Raw"], ["at_grader", "At PSA"], ["stale", `Stale (${staleCount})`], ...(basketballCount ? [["basketball", `Basketball (${basketballCount})`] as [string, string]] : []), ...(bulkLeft.length ? [["bulk", `Bulk (${bulkCount.toLocaleString("en-US")})`] as [string, string]] : [])]} />
        {isBulk && <Seg label="eBay" value={bulkFilter} onChange={(v) => setBulkFilter(v as BulkFilter)} options={BULK_FILTERS} />}
        <div className={s.row}>
          {!isBulk && <>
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
          </>}
          <input type="search" placeholder={isBulk ? "Search player, set, notes" : "Search set, parallel, cert"} aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {isBulk ? <BulkList rows={bulkList} sort={bulkSort} onSort={sortBy} onMoved={(id) => setMoved((m) => [...m, id])} /> : (
      <section className={s.grid} aria-label="Cards">
        {list.map((c) => {
          const v = scenarioValue(c, scen);
          const g = cardGain(c, scen);
          const on = selSet.has(c.id);
          // V1: the tile is a wrapper; the open button and the select checkbox are siblings (no control inside a button).
          return (
            <div key={c.id} className={`${s.tile} ${on ? s.tileOn : ""}`} data-tile onMouseMove={tilt} onMouseLeave={untilt}>
            <button type="button" className={s.open} onClick={() => { setZoom(null); setOpen(c); }} aria-label={`${c.player}, ${c.item}`}>
              <div className={s.label}>
                <span className={s.labelSet}>{c.item}</span>
                <span className={s.labelGrade} data-status={c.status}><small>{c.status === "graded" ? c.gradeLabel.split(" ")[0] : STATUS_LABEL[c.status]}</small>{c.status === "graded" ? c.gradeLabel.split(" ").slice(1).join(" ") : "—"}</span>
              </div>
              <div
                className={s.shot}
                onMouseMove={(e) => {
                  if (!c.imagePath || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
                  setZoom({ src: c.imagePath, x: e.clientX, y: e.clientY });
                }}
                onMouseLeave={() => setZoom(null)}
              >
                {c.imagePath ? <img src={c.imagePath} alt="" loading="lazy" /> : <div className={s.ph}><span>{c.player}</span></div>}
              </div>
              <div className={s.meta}>
                <div className={s.pl}>{c.player}{c.rare.rare && <span className={s.rareTag} title={c.rare.why.join(", ")}>Rare</span>}{c.stale && <span className={s.staleTag}>stale</span>}</div>
                <div className={s.nums}>
                  <span className={s.val}>{scen === "now" && c.valueTag === "No market" ? <small className={s.tag}>No market</small> : usd(v)}{scen === "now" && c.valueEst ? <small>{estTileTag(c.valueEst)}</small> : null}{scen === "now" && c.valueTag === "Your value" ? <small className={s.tag}> Your value</small> : null}</span>
                  <span className={tone(g)}>{signed(g)}</span>
                </div>
                {trends[c.id]?.wow ? <div className={`${s.sub} ${tone(trends[c.id].wow)}`}>{signed(trends[c.id].wow)} this week</div> : null}
                {sort === "date" && <div className={s.sub}>Added {c.dateAdded ?? "date unknown"}</div>}
                {c.status === "raw" && c.decision && <div className={s.sub}>{c.decision}</div>}
              </div>
            </button>
            <label className={s.pick} title="Select to add up">
              <input type="checkbox" checked={on} onChange={() => changeSel(toggleSelection(selected, c.id))} aria-label={`Select ${c.player}, ${c.item}`} />
            </label>
            </div>
          );
        })}
        {list.length === 0 && <div className={s.empty}>No cards match these filters. Clear the search or pick All.</div>}
      </section>
      )}

      {zoom && <Zoom {...zoom} />}
      {compsOpen && <CompsPanel cards={cards} inView={list} onClose={() => setCompsOpen(false)} />}
      {open && <Drawer card={open} series={trends[open.id]?.series ?? []} onClose={closeDrawer} />}
    </div>
  );
}

/**
 * R4: Bulk cards (CollX export), one line per row, every column sortable. Outside Vault value; "Move to Vault" makes a
 * raw Card for the weekly prices job and hides the row.
 */
function BulkList({ rows, sort, onSort, onMoved }: {
  rows: BulkRow[]; sort: { key: BulkSortKey; dir: "asc" | "desc" }; onSort: (k: BulkSortKey) => void; onMoved: (id: string) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const move = async (r: BulkRow) => {
    setBusy(r.id); setErr(null);
    try {
      const res = await fetch("/api/bulk/promote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: r.id }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      onMoved(r.id);
      router.refresh(); // the new raw card appears in the Vault
    } catch (e) {
      setErr(`${r.player ?? r.collxId}: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };
  const H = ({ k, label, cls }: { k: BulkSortKey; label: string; cls: string }) => (
    <span className={cls} aria-sort={sort.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort(k)}>{label}{sort.key === k ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</button>
    </span>
  );
  return (
    <section className={s.bulk} aria-label="Bulk cards">
      {err && <p className={s.warn} role="alert">{err}</p>}
      <div className={s.bulkHead}>
        <H k="photo" label="Photo" cls={s.bPhoto} />
        <H k="card" label="Card" cls={s.bCard} />
        <H k="qty" label="Qty" cls={s.bQty} />
        <H k="collx" label="CollX" cls={s.bVal} />
        <H k="ebay" label="eBay" cls={s.bEbay} />
        <H k="notes" label="Notes" cls={s.bNotes} />
        <span className={s.bAct} />
      </div>
      {rows.map((r) => {
        const href = ebayHref(r);
        const v = lineValue(r);
        return (
          <div key={r.id} className={s.bulkRow} data-bulk-row>
            <span className={s.bPhoto}>{r.photoFront ? <img src={r.photoFront} alt="" loading="lazy" /> : <span className={s.bNoPhoto} aria-hidden />}</span>
            <span className={s.bCard}>
              <b>{r.player ?? "Unknown"}</b> <span className={s.muted}>{bulkCardText(r, false)}</span>
              {r.isAuto && <span className={s.autoTag}>AUTO</span>}
            </span>
            <span className={s.bQty}>×{r.qty}</span>
            <span className={s.bVal}>{v === null ? "—" : usd(v, 2)} <small className={s.muted}>CollX</small></span>
            <span className={s.bEbay}>
              <span className={s.chip} data-ebay={r.ebayStatus}>{EBAY_LABEL[r.ebayStatus]}</span>
              {r.ebayRef && (href ? <a href={href} target="_blank" rel="noopener noreferrer">{r.ebayRef}</a> : <span className={s.muted}> {r.ebayRef}</span>)}
            </span>
            <span className={`${s.bNotes} ${s.muted}`}>{r.notes ?? ""}</span>
            <span className={s.bAct}>
              <button type="button" className={s.btn} disabled={busy !== null} onClick={() => move(r)}>{busy === r.id ? "Moving…" : "Move to Vault"}</button>
            </span>
          </div>
        );
      })}
      {rows.length === 0 && <div className={s.empty}>No bulk cards match. Clear the search or pick All.</div>}
    </section>
  );
}

/** Slab tilt: the tile leans toward the cursor and a light sheen follows it. CSS vars only, no re-render. */
function tilt(e: React.MouseEvent<HTMLElement>) {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const el = e.currentTarget, r = el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  el.style.setProperty("--ry", `${(x - 0.5) * 10}deg`);
  el.style.setProperty("--rx", `${(0.5 - y) * 8}deg`);
  el.style.setProperty("--mx", `${x * 100}%`);
  el.style.setProperty("--my", `${y * 100}%`);
}
function untilt(e: React.MouseEvent<HTMLElement>) {
  const el = e.currentTarget;
  for (const k of ["--rx", "--ry", "--mx", "--my"]) el.style.removeProperty(k);
}

/** Totals count up when they change, so a filter switch reads as movement, not a jump. */
function CountUp({ value, signed: sg = false }: { value: number; signed?: boolean }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now(), a = from.current, b = value, dur = 650;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(b); from.current = b; return; }
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - k, 4);
      setShown(a + (b - a) * e);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = b; };
  }, [value]);
  return <>{sg ? signed(Math.round(shown)) : usd(shown)}</>;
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

function Drawer({ card: c, series, onClose }: { card: CollectionCard; series: { week: string; value: number }[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const sales = useCompSales(c.id);
  const showScen = c.status === "raw" || c.status === "at_grader";
  return (
    <div className={s.backdrop} onClick={onClose}>
      <div className={s.drawer} role="dialog" aria-modal aria-label={c.item} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <button className={s.close} onClick={onClose} aria-label="Close">×</button>
        {c.imagePath && (
          <div className={`${s.dimg} ${zoomed ? s.zoomed : ""}`} onClick={() => setZoomed((z) => !z)}>
            <img src={c.imagePath} alt={c.item} />
          </div>
        )}
        <h2>{c.player}</h2>
        <p className={s.full}>{c.item}</p>
        <table className={s.tbl}><tbody>
          <tr><td>Grade</td><td>{c.gradeLabel}</td></tr>
          {c.cert && <tr><td>Cert</td><td>{c.cert}</td></tr>}
          {c.qty > 1 && <tr><td>Quantity</td><td>{c.qty}</td></tr>}
          {c.submissionId && <tr><td>PSA order</td><td>{c.submissionId}</td></tr>}
          <tr><td>Status</td><td>{STATUS_LABEL[c.status]}</td></tr>
          <tr><td>Date added</td><td>{c.dateAdded ?? "—"}</td></tr>
          <tr><td>Cost basis</td><td>{usd(c.cost, 2)}</td></tr>
          <tr><td>Value now</td><td>{c.valueTag === "No market" ? <span className={s.tag}>No market</span> : estDrawerText(c.valueNow, c.valueEst)}{c.valueTag === "Your value" && <> <span className={s.tag}>Your value</span>{c.market !== null && <span className={s.muted}> · market {usd(c.market, 2)}</span>}</>}</td></tr>
          {c.rare.rare && <tr><td>Rare</td><td><span className={s.rareTag}>Rare</span> <span className={s.muted}>{c.rare.why.join(", ")}</span></td></tr>}
          <tr><td>Priced</td><td className={c.stale ? s.warn : undefined}>{c.compAsOf ? `${c.compGrade} comp, ${c.compAsOf}${c.stale ? " (stale)" : ""}` : "no comp yet"}</td></tr>
          {c.pop && <tr><td>PSA pop</td><td>{c.pop.gem10 ?? "—"} PSA 10 of {c.pop.total ?? "—"} graded{c.pop.gemRate !== null ? ` (${Math.round(c.pop.gemRate * 100)}% gem)` : ""}</td></tr>}
          <tr><td>Gain or loss now</td><td className={tone(c.valueNow !== null && c.cost !== null ? c.valueNow - c.cost : null)}>{c.valueNow !== null && c.cost !== null ? signed(c.valueNow - c.cost) : "—"}</td></tr>
        </tbody></table>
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
        <p className={s.note}>
          {c.maxBid !== null && showScen && <>Snipe max bid for another copy: {usd(c.maxBid, 2)} (expected value if graded, after selling and grading fees, ÷ your target multiple, capped at a share of the raw price; same rule and settings as the Snipe board). </>}
          <a href={snipeHref(prefillFromComps(c.item, c.player, c.cert, c.gradeLabel.split(" ")[0], c.comps))}>Snipe another copy →</a>
        </p>
        <h3>Price records</h3>
        <table className={`${s.tbl} ${s.records}`}><tbody>
          {c.comps.map((p, i) => (
            <Fragment key={i}>
              <tr><td>{p.grade}</td><td>{usd(p.price, 2)}</td><td className={s.muted}>{compLabel(p)}</td><td className={s.muted}>{p.asOf}</td></tr>
              {vaultComp(c.comps, p.grade) === p && <tr className={s.evRow}><td colSpan={4}><Evidence comp={p} sales={sales} /></td></tr>}
            </Fragment>
          ))}
        </tbody></table>
        <SetValue card={c} />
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

/**
 * R3 "Set value": Karim's own value for the card at its grade (CardComp owner_set). It stands until a newer sale median
 * replaces it; Card Ladder values and estimates never do.
 */
function SetValue({ card: c }: { card: CollectionCard }) {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const grade = c.compGrade;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(price.replace(/[$,\s]/g, ""));
    if (!(n > 0)) { setErr("Enter a value above 0."); return; }
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/comps/owner", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cardId: c.id, grade, price: n, note }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      window.location.assign(`/collection?card=${encodeURIComponent(c.id)}`); // reload with this drawer open
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  if (!open) return <p className={s.note}><button type="button" className={s.btn} onClick={() => setOpen(true)}>Set value</button></p>;
  return (
    <form className={s.setValue} onSubmit={save} aria-label="Set value">
      <label>Your value ({grade}) <input inputMode="decimal" autoFocus required value={price} onChange={(e) => setPrice(e.target.value)} placeholder="$" aria-label="Your value" /></label>
      <label>Note <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="why (optional)" aria-label="Note" /></label>
      <div>
        <button type="submit" className={s.btn} disabled={busy}>{busy ? "Saving…" : "Save"}</button>{" "}
        <button type="button" className={s.btn} onClick={() => { setOpen(false); setErr(null); }} disabled={busy}>Cancel</button>
      </div>
      <p className={s.muted}>Saved as your value for {grade} today. A newer 90-day sale median replaces it; Card Ladder values do not.</p>
      {err && <p className={s.warn} role="alert">{err}</p>}
    </form>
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

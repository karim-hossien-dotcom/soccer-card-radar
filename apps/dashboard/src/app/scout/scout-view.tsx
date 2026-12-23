"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CLASS_FILTERS, CLASS_TAG, FILTER_LABEL, HOME_ZOOM, MARKET_NOTE, NO_MARKET, READ_LABEL, READ_SHORT, cardLine, clubMarkers, findPlayer, fmtCount, fmtDay, fmtGoalsAssists,
  fmtRating, leagueGroups, marketLine, marketRead, markerOf, shownPlayers,
  type ClassFilter, type GlobeView, type MarketRead, type ScoutData, type ScoutMarker, type ScoutPlayer,
} from "@/lib/scout";
import { MAP_WAIT_MS, chooseEngine, loadStadiums, nextPress, stadiumFor, type EngineFacts } from "@/lib/stadium";
import stadiumsRaw from "@/data/stadiums.json";
import Globe, { cityTarget, type FlyTarget } from "./globe";
import type StadiumMapType from "./stadium-map";
import type { MapFlight } from "./stadium-map";
import s from "./scout.module.css";

/** The gold /50 read. The panel shows the full phrase. The list shows the short word to sighted users and gives screen
 * readers the full phrase as real text (the short word is hidden from them), so nothing depends on aria-label on a span. */
function ReadChip({ read, short }: { read: MarketRead; short?: boolean }) {
  if (!short) return <span className={s.read} data-read={read}>{READ_LABEL[read]}</span>;
  return (
    <span className={s.read} data-read={read} data-short="1">
      <span aria-hidden="true">{READ_SHORT[read]}</span>
      <span className={s.srOnly}>{READ_LABEL[read]}</span>
    </span>
  );
}

/** One league in the list. On a phone in All view the card is capped and scrolls inside (CSS); while rows are still
 * out of sight below, a pinned cue says how many. The cue is visual only: screen readers have the whole list. */
function LeagueCard({ league, view, children }: { league: string; view: ClassFilter; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(0);
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0; }, [view]); // a new filter is a new list: start at its top
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (el.scrollHeight <= el.clientHeight + 1) { setBelow(0); return; }
      const edge = el.getBoundingClientRect().bottom;
      setBelow([...el.querySelectorAll("ol > li")].filter((li) => { const r = li.getBoundingClientRect(); return r.top + r.height / 2 > edge; }).length);
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => { el.removeEventListener("scroll", measure); window.removeEventListener("resize", measure); };
  }, [view, children]);
  return (
    <div ref={ref} className={s.league} data-league={league}>
      {children}
      {below > 0 && <div className={s.more} data-more={below} aria-hidden="true"><span>{below} more below</span></div>}
    </div>
  );
}

/** R6: club -> stadium rows (src/data/stadiums.json). A club with no row flies to its city only. */
const STADIUMS = loadStadiums(stadiumsRaw);

export default function ScoutView({ data, mapOff = false }: { data: ScoutData; mapOff?: boolean }) {
  const [filter, setFilter] = useState<ClassFilter>("all");
  // The globe shows the cities of the players the list shows under the filter, and no others.
  const shown = useMemo(() => shownPlayers(data, filter), [data, filter]);
  const markers = useMemo(() => clubMarkers(data, shown), [data, shown]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [target, setTarget] = useState<FlyTarget | null>(null);
  const [reveal, setReveal] = useState(0);
  const nonce = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const player = findPlayer(data, selectedId);
  const marker = markerOf(markers, selectedId);
  const start = useMemo<GlobeView>(() => ({ lng: markers[0]?.lng ?? 10, lat: 25, zoom: HOME_ZOOM }), [markers]);

  // R6: the street map (MapLibre) arrives by a dynamic import, in the browser only, so no other page carries it. The
  // SVG globe is on screen until the map has drawn its first full frame, and stays for good if it cannot.
  const [StadiumMap, setStadiumMap] = useState<typeof StadiumMapType | null>(null);
  const [facts, setFacts] = useState<EngineFacts>({ started: null, loaded: false, failed: false, waitedMs: 0 });
  useEffect(() => {
    if (mapOff) { setFacts((f) => ({ ...f, started: false })); return; }
    let live = true;
    import("./stadium-map").then((m) => { if (live) setStadiumMap(() => m.default); }).catch(() => { if (live) setFacts((f) => ({ ...f, started: false })); });
    const t = setTimeout(() => { if (live) setFacts((f) => ({ ...f, waitedMs: MAP_WAIT_MS })); }, MAP_WAIT_MS);
    return () => { live = false; clearTimeout(t); };
  }, [mapOff]);
  const engine = chooseEngine(facts);
  const [flight, setFlight] = useState<MapFlight | null>(null);
  /** true once a flight has gone in to a club; a second press on the same player, or "Whole globe", flies back out. */
  const [away, setAway] = useState(false);
  const flyOut = (m: { lat: number; lng: number } | null) => {
    const n = ++nonce.current;
    setAway(false);
    setFlight((f) => (f ? { ...f, nonce: n, out: true } : null));
    if (m) setTarget({ lat: m.lat, lng: m.lng, zoom: HOME_ZOOM, nonce: n });
  };

  /** The one way anything is picked: list row, league name, marker or the panel's city switcher. */
  const select = (id: string, fromList = false) => {
    const dir = nextPress(id, selectedId, away);
    setSelectedId(id);
    const m = markerOf(markers, id);
    if (m && dir === "out") flyOut(m);
    else if (m) {
      const n = ++nonce.current, club = findPlayer(data, id)?.club ?? "";
      setTarget(cityTarget(m, n));
      setFlight({ nonce: n, out: false, city: { lat: m.lat, lng: m.lng }, club, stadium: stadiumFor(STADIUMS, club) });
      setAway(true);
    }
    if (fromList && m) setReveal((n) => n + 1);
  };
  // Phone: the list sits above the globe, so bring the globe into view to show the flight. Runs after the panel has
  // rendered (its height moves the page), and jumps instead of gliding when the user asked for reduced motion.
  useEffect(() => {
    if (!reveal || !window.matchMedia("(max-width: 900px)").matches) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stageRef.current?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }, [reveal]);

  /** A marker opens its best-rated player; pressing the open club's marker again flies back out. */
  const pickMarker = (id: string) => {
    const m = markers.find((x) => x.id === id);
    const pid = m && selectedId && m.playerIds.includes(selectedId) ? selectedId : m?.playerIds[0];
    if (pid) select(pid);
  };

  /** A player the new filter does not show cannot stay open: his city is no longer on the globe. */
  const pickFilter = (f: ClassFilter) => {
    setFilter(f);
    if (selectedId && !shownPlayers(data, f).some((p) => p.id === selectedId)) { setSelectedId(null); if (away) flyOut(marker); }
  };

  return (
    <div className={s.layout}>
      <div className={s.side}>
        <div className={s.seg} role="group" aria-label="Card class">
          {CLASS_FILTERS.map((f) => <button key={f} type="button" aria-pressed={f === filter} data-filter={f} onClick={() => pickFilter(f)}>{FILTER_LABEL[f]}</button>)}
        </div>
        <section className={s.leagues} aria-label="Leagues" data-leagues data-view={filter}>
          {data.leagues.map((l) => {
            const groups = leagueGroups(l, filter);
            const first = groups.find((g) => g.players.length > 0)?.players[0];
            return (
              <LeagueCard key={l.league} league={l.league} view={filter}>
                <button type="button" className={s.leagueHead} disabled={!first} onClick={() => first && select(first.id, true)} aria-label={`${l.league}${l.country ? `, ${l.country}` : ""}: fly to the top player`}>
                  <b>{l.league}</b>
                  {l.country && <span>{l.country}</span>}
                </button>
                {!first ? <p className={s.none} data-none>none yet</p> : groups.map((g) => (
                  <div key={g.cls} data-class={g.cls}>
                    {filter === "all" && <h3 className={s.groupHead}>{FILTER_LABEL[g.cls]}</h3>}
                    <ol className={s.rookies} aria-label={`${l.league}: ${FILTER_LABEL[g.cls]}`}>
                      {g.players.map((p) => {
                        const read = marketRead(p.market);
                        return (
                          <li key={p.id}>
                            <button type="button" className={s.rookie} aria-pressed={p.id === selectedId} onClick={() => select(p.id, true)}>
                              <span className={s.rank}>{p.rank}</span>
                              <span className={s.who}><b>{p.player}</b><span>{p.club || "Club not listed"}</span></span>
                              {read && <ReadChip read={read} short />}
                              <span className={s.rating} title="Season average rating">{fmtRating(p.stats.rating)}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ))}
              </LeagueCard>
            );
          })}
        </section>
      </div>

      <div className={s.stage} ref={stageRef}>
        <div className={s.stageBox} data-stage data-engine={engine === "map" ? "map" : "globe"} data-map-state={engine}>
          {engine !== "map" && <Globe markers={markers} selectedId={marker?.id ?? null} target={target} start={start} onPick={pickMarker} onHome={() => setAway(false)} />}
          {StadiumMap && engine !== "globe" && (
            <StadiumMap
              markers={markers} selectedId={marker?.id ?? null} flight={flight} home={{ lat: start.lat, lng: start.lng }} shown={engine === "map"}
              onPick={pickMarker} onHome={() => flyOut(marker)}
              onReady={() => setFacts((f) => ({ ...f, started: true, loaded: true }))} onFail={() => setFacts((f) => ({ ...f, failed: true }))}
            />
          )}
        </div>
        {markers.length === 0 && <p className={s.none}>{filter === "all" ? "No club cities with coordinates yet." : `No ${FILTER_LABEL[filter].toLowerCase()} players on the map yet.`}</p>}
      </div>

      <aside className={s.panel} aria-label="Player">
        {/* Only the name is announced on a pick, not the whole panel. Always mounted so screen readers hear the change. */}
        <p className={s.srOnly} aria-live="polite" data-announce>{player ? [player.player, player.club, stadiumFor(STADIUMS, player.club)?.stadium].filter(Boolean).join(", ") : ""}</p>
        {player
          ? <PlayerPanel player={player} marker={marker} data={data} ground={stadiumFor(STADIUMS, player.club)?.stadium ?? null} onSelect={(id) => select(id)} />
          : <p className={s.none}>Pick a league, a player or a marker on the globe.</p>}
      </aside>
    </div>
  );
}

function PlayerPanel({ player: p, marker, data, ground, onSelect }: { player: ScoutPlayer; marker: ScoutMarker | null; data: ScoutData; ground: string | null; onSelect: (id: string) => void }) {
  const here = (marker?.playerIds ?? []).map((id) => findPlayer(data, id)).filter((x): x is ScoutPlayer => !!x);
  const st = p.stats;
  const read = marketRead(p.market);
  const line: [string, string][] = [["Apps", fmtCount(st.apps)], ["Starts", fmtCount(st.starts)], ["Goals", fmtCount(st.goals)], ["Assists", fmtCount(st.assists)], ["Avg rating", fmtRating(st.rating)]];
  return (
    <div data-player={p.id}>
      {here.length > 1 && (
        <div className={s.switch} role="group" aria-label="Players in this city">
          {here.map((x) => <button key={x.id} type="button" className={s.chip} aria-pressed={x.id === p.id} onClick={() => onSelect(x.id)}>{x.player}</button>)}
        </div>
      )}
      <h2 className={s.name}>{p.player}</h2>
      <p className={s.meta}>
        {[p.age === null ? null : `Age ${p.age}`, p.club || null, p.city || null].filter(Boolean).join(" · ") || "Club not listed"}
      </p>
      <p className={s.sub}>{[p.league, p.country].filter(Boolean).join(", ")} · ranked {p.rank} in his class by season rating</p>
      {ground && <p className={s.sub} data-ground>Home ground: {ground}</p>}
      <p className={s.tags}><span className={s.classTag} data-class-tag={p.cls}>{CLASS_TAG[p.cls]}</span></p>
      {!marker && <p className={s.none}>No map location for this club yet.</p>}

      <h3 className={s.h}>Rookie cards</h3>
      {p.cards.length === 0 ? <p className={s.none}>No rookie cards listed.</p> : (
        <ul className={s.cards}>{p.cards.map((c, i) => <li key={i}>{cardLine(c)}</li>)}</ul>
      )}

      {p.market && (<>
      <h3 className={s.h}>Gold /50 market</h3>
      {/* The one price on this page: a sold median the coordinator sources and writes into the file (SC2). Never computed here. */}
      <p className={s.market} data-market>
        <span>{marketLine(p.market)}</span>
        {read && <ReadChip read={read} />}
        {marketLine(p.market) !== NO_MARKET && <small className={s.marketNote} data-market-note>{MARKET_NOTE}</small>}
      </p>
      </>)}

      <h3 className={s.h}>Season</h3>
      <dl className={s.line}>{line.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>

      <h3 className={s.h}>Games</h3>
      {p.games.length === 0 ? <p className={s.none}>No games logged yet.</p> : (
        <ol key={p.id} className={s.games} aria-label="Games, newest first" tabIndex={0}>
          {p.games.map((g, i) => (
            <li key={i} className={s.game}>
              <span className={s.gDate}>{fmtDay(g.date)}</span>
              <b className={s.gOpp}>{g.opponent || "Opponent not listed"}</b>
              <span className={s.gScore}>{g.score || "\u2014"}</span>
              <dl className={s.gStats}>
                <div><dt>Rating</dt><dd>{fmtRating(g.rating)}</dd></div>
                <div><dt>Min</dt><dd>{fmtCount(g.minutes)}</dd></div>
                <div><dt>G / A</dt><dd>{fmtGoalsAssists(g.goals, g.assists)}</dd></div>
              </dl>
              {g.highlightUrl && <a className={s.watch} href={g.highlightUrl} target="_blank" rel="noopener noreferrer" aria-label={`Watch highlights: ${g.opponent}, ${fmtDay(g.date)} (opens in a new tab)`}>Watch</a>}
            </li>
          ))}
        </ol>
      )}

      {p.ebay.length > 0 && (
        <>
          <h3 className={s.h}>eBay</h3>
          <div className={s.ebay}>
            {p.ebay.map((e, i) => <a key={i} className="btn" href={e.url} target="_blank" rel="noopener noreferrer" aria-label={`${e.label} on eBay (opens in a new tab)`}>{e.label}</a>)}
          </div>
        </>
      )}
      {p.sourceUrl && <p className={s.src}><a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">Stats source</a></p>}
    </div>
  );
}

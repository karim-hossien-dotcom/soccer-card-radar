"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  HOME_ZOOM, cardLine, findPlayer, fmtCount, fmtDay, fmtGoalsAssists, fmtRating, markerOf, topRookies,
  type GlobeView, type ScoutData, type ScoutMarker, type ScoutPlayer,
} from "@/lib/scout";
import Globe, { cityTarget, type FlyTarget } from "./globe";
import s from "./scout.module.css";

export default function ScoutView({ data, markers }: { data: ScoutData; markers: ScoutMarker[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [target, setTarget] = useState<FlyTarget | null>(null);
  const [reveal, setReveal] = useState(0);
  const nonce = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const player = findPlayer(data, selectedId);
  const marker = markerOf(markers, selectedId);
  const start = useMemo<GlobeView>(() => ({ lng: markers[0]?.lng ?? 10, lat: 25, zoom: HOME_ZOOM }), [markers]);

  /** The one way anything is picked: list row, league name, marker or the panel's city switcher. */
  const select = (id: string, fromList = false) => {
    setSelectedId(id);
    const m = markerOf(markers, id);
    if (m) setTarget(cityTarget(m, ++nonce.current));
    if (fromList && m) setReveal((n) => n + 1);
  };
  // Phone: the list sits above the globe, so bring the globe into view to show the flight. Runs after the panel has
  // rendered (its height moves the page), and jumps instead of gliding when the user asked for reduced motion.
  useEffect(() => {
    if (!reveal || !window.matchMedia("(max-width: 900px)").matches) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stageRef.current?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }, [reveal]);

  return (
    <div className={s.layout}>
      <section className={s.leagues} aria-label="Leagues" data-leagues>
        {data.leagues.map((l) => {
          const top = topRookies(l);
          return (
            <div key={l.league} className={s.league} data-league={l.league}>
              <button type="button" className={s.leagueHead} disabled={top.length === 0} onClick={() => top[0] && select(top[0].id, true)} aria-label={`${l.league}${l.country ? `, ${l.country}` : ""}: fly to the top rookie`}>
                <b>{l.league}</b>
                {l.country && <span>{l.country}</span>}
              </button>
              {top.length === 0 ? <p className={s.none}>No rookies listed.</p> : (
                <ol className={s.rookies}>
                  {top.map((p) => (
                    <li key={p.id}>
                      <button type="button" className={s.rookie} aria-pressed={p.id === selectedId} onClick={() => select(p.id, true)}>
                        <span className={s.rank}>{p.rank}</span>
                        <span className={s.who}><b>{p.player}</b><span>{p.club || "Club not listed"}</span></span>
                        <span className={s.rating} title="Season average rating">{fmtRating(p.stats.rating)}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          );
        })}
      </section>

      <div className={s.stage} ref={stageRef}>
        <Globe markers={markers} selectedId={marker?.id ?? null} target={target} start={start} onPick={(id) => { const m = markers.find((x) => x.id === id); if (m?.playerIds[0]) select(m.playerIds[0]); }} />
        {markers.length === 0 && <p className={s.none}>No club cities with coordinates yet.</p>}
      </div>

      <aside className={s.panel} aria-label="Player">
        {/* Only the name is announced on a pick, not the whole panel. Always mounted so screen readers hear the change. */}
        <p className={s.srOnly} aria-live="polite" data-announce>{player ? `${player.player}${player.club ? `, ${player.club}` : ""}` : ""}</p>
        {player
          ? <PlayerPanel player={player} marker={marker} data={data} onSelect={(id) => select(id)} />
          : <p className={s.none}>Pick a league, a rookie or a marker on the globe.</p>}
      </aside>
    </div>
  );
}

function PlayerPanel({ player: p, marker, data, onSelect }: { player: ScoutPlayer; marker: ScoutMarker | null; data: ScoutData; onSelect: (id: string) => void }) {
  const here = (marker?.playerIds ?? []).map((id) => findPlayer(data, id)).filter((x): x is ScoutPlayer => !!x);
  const st = p.stats;
  const line: [string, string][] = [["Apps", fmtCount(st.apps)], ["Starts", fmtCount(st.starts)], ["Goals", fmtCount(st.goals)], ["Assists", fmtCount(st.assists)], ["Avg rating", fmtRating(st.rating)]];
  return (
    <div data-player={p.id}>
      {here.length > 1 && (
        <div className={s.switch} role="group" aria-label="Rookies in this city">
          {here.map((x) => <button key={x.id} type="button" className={s.chip} aria-pressed={x.id === p.id} onClick={() => onSelect(x.id)}>{x.player}</button>)}
        </div>
      )}
      <h2 className={s.name}>{p.player}</h2>
      <p className={s.meta}>
        {[p.age === null ? null : `Age ${p.age}`, p.club || null, p.city || null].filter(Boolean).join(" · ") || "Club not listed"}
      </p>
      <p className={s.sub}>{[p.league, p.country].filter(Boolean).join(", ")} · ranked {p.rank} by season rating</p>
      {!marker && <p className={s.none}>No map location for this club yet.</p>}

      <h3 className={s.h}>Rookie cards</h3>
      {p.cards.length === 0 ? <p className={s.none}>No rookie cards listed.</p> : (
        <ul className={s.cards}>{p.cards.map((c, i) => <li key={i}>{cardLine(c)}</li>)}</ul>
      )}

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

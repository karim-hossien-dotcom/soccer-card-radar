import type { Metadata } from "next";
import { loadWatch } from "./watch-load";
import { EMPTY_TEXT, RULE_LINE, bidLine, isStale, maxRuleText, photoText, popText, runLine, usd, valueText, type WatchTarget } from "@/lib/watch";
import TimeLeft from "./time-left";
import s from "./watch.module.css";
import { uatDelay } from "@/lib/uat-delay";

export const metadata: Metadata = { title: "Targets" };
export const dynamic = "force-dynamic";

/** W1: Karim's eBay watchlist targets from the newest run of the every-3-days watchlist job. Read only: the page shows
 * what the job wrote, links to the eBay listing and does nothing else (no bid, offer, approve or scan control here). */
export default async function SnipePage() {
  let view;
  try {
    await uatDelay(); // UAT only; no wait in production
    view = await loadWatch();
  } catch (e) {
    return <p className="notice">Couldn&apos;t load the watchlist targets: {(e as Error).message}</p>;
  }
  const renderedAt = Date.now();
  const line = runLine(view, renderedAt);
  const picks = view.tiers.reduce((n, t) => n + t.targets.length, 0);
  return (
    <>
      <header className="page-head">
        <h1>Watchlist targets</h1>
        {line && <p data-run data-stale={isStale(view.runAt, renderedAt) ? "" : undefined}>{line} Bids and shipping are as of the check.</p>}
        <p className={s.rule}>{RULE_LINE}</p>
      </header>
      {!view.runAt ? <p className="notice">{EMPTY_TEXT}</p> : (
        <>
          {picks === 0 && <p className="notice">No top picks in this run.</p>}
          {view.tiers.map(({ tier, label, targets }) => (
            <section key={tier} aria-label={`${label} targets`} data-tier={tier}>
              <h2 className={`section ${s.tierHead}`} data-tier-head>{label} <span className={s.count}>{targets.length}</span></h2>
              {targets.length === 0 ? <p className={s.none}>None in this run.</p> : (
                <div className={s.grid}>
                  {targets.map((t) => <TargetCard key={t.id} t={t} renderedAt={renderedAt} />)}
                </div>
              )}
            </section>
          ))}
          {view.also.length > 0 && (
            <section aria-label="Also checked" data-also>
              <h2 className={`section ${s.tierHead}`} data-tier-head>Also checked <span className={s.count}>{view.also.length}</span></h2>
              <ul className={s.also}>
                {view.also.map((t) => (
                  <li key={t.id}>
                    <span className={s.alsoCard}><CardName t={t} /></span>
                    <span className={s.alsoNums}>{bidLine(t)} · Max bid <b>{usd(t.maxBid, "none")}</b></span>
                    {t.why && <span className={s.alsoWhy}>{t.why}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}

/** The card name, linked to the eBay listing only when the row's url is an https://www.ebay.com/itm/ link. */
function CardName({ t }: { t: WatchTarget }) {
  return t.url ? <a href={t.url} target="_blank" rel="noopener noreferrer">{t.card}</a> : <>{t.card}</>;
}

function TargetCard({ t, renderedAt }: { t: WatchTarget; renderedAt: number }) {
  const rule = maxRuleText(t.maxRule);
  return (
    <article className={s.card} data-item={t.ebayItemId}>
      <h3 className={s.name}><CardName t={t} /></h3>
      {!t.url && <p className={s.small}>No eBay link for this row.</p>}
      <p className={s.live}>
        <span>{bidLine(t)}</span>
        <TimeLeft endsAt={t.endsAt} renderedAt={renderedAt} none={t.kind === "buy_it_now" ? "No end time" : "End time not recorded"} />
      </p>
      <div className={s.max}>
        <span className={s.maxLabel}>Max bid</span>
        <b className={s.maxValue}>{usd(t.maxBid, "No max bid")}</b>
        <span className={s.small}>
          {[rule, t.maxAllIn !== null ? `${usd(t.maxAllIn)} all-in with shipping` : null].filter(Boolean).join(" · ") || "The run set no max for this card."}
        </span>
      </div>
      <dl className={s.values}>
        <div><dt>Raw</dt><dd>{valueText(t.raw, t.rawN)}</dd></div>
        <div><dt>PSA 9</dt><dd>{valueText(t.psa9, t.psa9N)}</dd></div>
        <div><dt>PSA 10</dt><dd>{valueText(t.psa10, t.psa10N)}</dd></div>
      </dl>
      {t.valuesNote && <p className={s.small}>{t.valuesNote}</p>}
      <p className={s.facts}>
        <span>{t.popTotal === null || t.pop10 === null ? `PSA ${popText(t)}` : `PSA pop: ${popText(t)}`}</span>
        <span>Grading fee: {usd(t.gradingFee, "not recorded")}</span>
      </p>
      {t.why && <p className={s.why}>{t.why}</p>}
      <p className={s.photo}>
        <span className={s.chip} data-verdict={t.photoVerdict ?? "none"}>{photoText(t.photoVerdict)}</span>
        {t.photoNotes && <span>{t.photoNotes}</span>}
      </p>
    </article>
  );
}

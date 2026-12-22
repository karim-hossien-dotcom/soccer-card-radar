import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadShareCard } from "../../share-load";
import CardPhoto from "../../../card-photo";
import Logo, { LogoMark } from "../../../logo";
import s from "../../share.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Share card", robots: { index: false, follow: false } };

/** R2: the share card for one Vault card, 390 x 844, with no price, value or cost on it (share-load.ts reads none).
 * It is a page under the login like every other: src/middleware.ts covers every path not on its OPEN list
 * (src/lib/site-lock.test.ts). On a phone the card fills the screen, ready for a screenshot; the wordmark leads back. */
export default async function SharePage({ params }: { params: { id: string } }) {
  const c = await loadShareCard(params.id);
  if (!c) notFound();
  const back = `/collection?card=${encodeURIComponent(c.id)}`;
  return (
    <div className={s.stage}>
      <a className={s.back} href={back}>← Back to the squad</a>
      <article className={s.card} data-share-card aria-label={`Share card: ${c.player}, ${c.cardLine}`}>
        <span className={s.crops} aria-hidden="true" data-crops />
        <div className={s.top}>
          <a className={s.mark} href={back} aria-label="Futball Kollection: back to the squad"><LogoMark /><span className={s.srOnly}>Futball Kollection</span></a>
          <span className="chip chip-red">From the squad</span>
        </div>
        <div className={s.photoWrap}>
          {c.kitNumber !== null && <div className={s.bigNum} aria-hidden="true" data-kit={c.kitNumber}>{c.kitNumber}</div>}
          {c.imagePath && <div className={s.photo}><CardPhoto src={c.imagePath} alt={`${c.player}, ${c.cardLine}`} loupe={false} lightbox={false} tilt /></div>}
        </div>
        <div className={s.names}>
          <h1>{c.player}</h1>
          {c.kitNumber !== null && <span className={s.srOnly}>Shirt number now: {c.kitNumber}</span>}
          <p>{c.cardLine}</p>
        </div>
        <dl className={s.strip} data-strip>
          {c.serial && <div><dt>Serial</dt><dd>{c.serial}</dd></div>}
          <div><dt>Card</dt><dd>{c.cardGrade}</dd></div>
          {c.autoGrade && <div><dt>Auto</dt><dd>{c.autoGrade}</dd></div>}
        </dl>
        {c.pop && (
          <div className={s.rare} data-block="rare">
            {c.pop.segments.length > 0 && (
              <div className={s.bar} role="img" aria-label={c.pop.barLabel}>
                {c.pop.segments.map((g) => <div key={g.key} data-seg={g.key} style={{ flexGrow: g.count }}>{g.key === "gem10" && c.pop!.label ? <span>{c.pop!.label}</span> : null}</div>)}
              </div>
            )}
            {c.pop.segments.length === 0 && c.pop.label && <p className={s.popLine}>{c.pop.label}</p>}
            <p>{c.pop.caption}</p>
          </div>
        )}
        {c.cta && <p className={s.cta} data-cta>{c.cta}</p>}
        <div className={s.foot} data-share-foot><Logo label="Futball Kollection" /></div>
      </article>
    </div>
  );
}

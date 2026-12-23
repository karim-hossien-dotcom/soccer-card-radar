"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { originPercent, tiltFor, largerSrc, tiltOn } from "@/lib/photo-zoom";
import s from "./card-photo.module.css";

type Props = {
  src: string; alt: string;
  /** Heading of the full-screen view (the card's name). */
  title?: string;
  /** Loupe: the photo enlarges 2.5x under a mouse pointer and follows it. */
  loupe?: boolean;
  /** Full-screen view: the photo is a button (click, Enter, tap). Without it the photo is a plain figure. */
  lightbox?: boolean;
  /** Pointer tilt and the one glare layer. R7: ignored while the loupe is on (see tiltOn), so in effect the share card. */
  tilt?: boolean;
  /** view-transition-name for the thumbnail-to-photo morph. */
  vtName?: string;
  /** Text for the button instead of the photo (a "View photo" control beside a photo that is itself another control). */
  trigger?: string;
  className?: string;
};

/**
 * R5: one card photo with its inspection tools. The loupe and the tilt are mouse-only extras (hover + fine pointer, and
 * off under reduced motion: the rules are in the stylesheet); the full-screen view is the keyboard and touch path. The
 * glare is a separate layer above the photo (pointer-events: none): nothing is ever drawn into the photo itself.
 */
export default function CardPhoto({ src, alt, title, loupe = true, lightbox = true, tilt: wantTilt = false, vtName, trigger, className }: Props) {
  const tilt = tiltOn(wantTilt, loupe);
  const frame = useRef<HTMLElement | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [shown, setShown] = useState(src);
  const [zoomed, setZoomed] = useState(false);
  const titleId = useId();
  useEffect(() => { setShown(src); }, [src]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  /** First hover or first open: if the address is a small variant, fetch the larger one and swap it in when it has loaded. */
  const wantLarger = useCallback(() => {
    const big = largerSrc(src);
    if (big === src || shown === big) return;
    const im = new window.Image();
    im.onload = () => setShown(big);
    im.src = big;
  }, [src, shown]);

  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    last.current = { x: e.clientX, y: e.clientY };
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const el = frame.current, b = box.current, p = last.current;
      if (!el || !b || !p) return;
      const o = originPercent(b.getBoundingClientRect(), p.x, p.y);
      el.style.setProperty("--x", `${o.x}%`);
      el.style.setProperty("--y", `${o.y}%`);
      if (tilt) { const t = tiltFor(o.x, o.y); el.style.setProperty("--rx", `${t.rx}deg`); el.style.setProperty("--ry", `${t.ry}deg`); }
    });
  };

  const open = () => { wantLarger(); setZoomed(false); if (dlg.current && !dlg.current.open) dlg.current.showModal(); };
  const close = () => dlg.current?.close();
  /** A click on the backdrop lands on the <dialog> itself, outside its box. */
  const outside = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  };
  /** 1x <-> 2.5x; going in, the clicked point stays under the pointer. */
  const toggle = (e: React.MouseEvent) => {
    const sc = scroller.current;
    if (!sc) return;
    const r = sc.getBoundingClientRect();
    const fx = e.clientX ? (e.clientX - r.left) / r.width : 0.5, fy = e.clientY ? (e.clientY - r.top) / r.height : 0.5;
    const next = !zoomed;
    setZoomed(next);
    requestAnimationFrame(() => { sc.scrollLeft = next ? fx * sc.scrollWidth - sc.clientWidth / 2 : 0; sc.scrollTop = next ? fy * sc.scrollHeight - sc.clientHeight / 2 : 0; });
  };

  const common = {
    className: `${s.frame} ${className ?? ""}`,
    "data-photo": "", "data-loupe": loupe ? "" : undefined, "data-tilt": tilt ? "" : undefined,
    style: vtName ? ({ viewTransitionName: vtName } as React.CSSProperties) : undefined,
    onPointerMove: loupe || tilt ? move : undefined,
    onPointerEnter: loupe ? (e: React.PointerEvent) => { if (e.pointerType === "mouse") wantLarger(); } : undefined,
  };
  const inner = (
    <span className={s.tiltBox}>
      <span className={s.loupe} ref={box}><img src={shown} alt={lightbox ? "" : alt} draggable={false} /></span>
      {tilt && <span className={s.glare} aria-hidden="true" data-glare />}
    </span>
  );
  if (!lightbox) return <span {...common} ref={(el) => { frame.current = el; }}>{inner}</span>;
  return (
    <>
      {trigger
        ? <button type="button" className={className} ref={(el) => { frame.current = el; }} onClick={open} aria-haspopup="dialog" aria-label={`${trigger}: ${alt}`} data-photo-trigger>{trigger}</button>
        : <button type="button" {...common} ref={(el) => { frame.current = el; }} onClick={open} aria-haspopup="dialog" aria-label={`Open the photo full screen: ${alt}`}>{inner}</button>}
      <dialog ref={dlg} className={s.lb} aria-labelledby={titleId} onClick={outside} onClose={() => { setZoomed(false); frame.current?.focus(); }} data-lightbox>
        <div className={s.lbBar}>
          <p id={titleId} className={s.lbTitle}>{title ?? alt}</p>
          <button type="button" className={s.lbClose} onClick={close} aria-label="Close the photo">×</button>
        </div>
        <div className={s.lbScroll} ref={scroller} data-zoomed={zoomed ? "" : undefined}>
          <button type="button" className={s.lbImg} onClick={toggle} aria-pressed={zoomed} aria-label={zoomed ? "Zoom out to the whole card" : "Zoom in 2.5 times"}>
            <img src={shown} alt={alt} draggable={false} />
          </button>
        </div>
        <p className={s.lbHint}>{zoomed ? "Scroll or drag to move. Tap the photo to zoom out." : "Tap the photo to zoom in. Pinch works too."}</p>
      </dialog>
    </>
  );
}

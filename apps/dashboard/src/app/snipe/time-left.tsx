"use client";

import { useEffect, useState } from "react";
import { timeLeft, hasEnded, endsWords } from "@/lib/watch";
import s from "./watch.module.css";

/** Time left on one listing. The server's clock for the server render and the first client render (same HTML, no
 * hydration error), then the browser's clock, refreshed every 30s. */
export default function TimeLeft({ endsAt, renderedAt, none }: { endsAt: string | null; renderedAt: number; none: string }) {
  const [now, setNow] = useState(renderedAt);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const text = timeLeft(endsAt, now);
  const words = endsWords(endsAt, now); // P17: "Ends today 2:04 PM ET" ahead of the time left
  return <span className={s.time} data-ended={hasEnded(endsAt, now) ? "" : undefined} data-soon={words ? "" : undefined}>{words ? `${words}, ${text}` : text ?? none}</span>;
}

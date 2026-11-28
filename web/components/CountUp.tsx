"use client";

import { useEffect, useState } from "react";

/** Counts up to a number. The real value is what the server sends, and what shows if motion is off. */
export function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    setShown(value);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0, start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / 900);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // Browsers can pause animation frames. A half-counted number would be a wrong number, so always finish.
    const finish = setTimeout(() => { cancelAnimationFrame(frame); setShown(value); }, 1100);
    return () => { cancelAnimationFrame(frame); clearTimeout(finish); };
  }, [value]);
  return <><span aria-hidden="true">{shown}{suffix}</span><span className="sr-only">{value}{suffix}</span></>;
}

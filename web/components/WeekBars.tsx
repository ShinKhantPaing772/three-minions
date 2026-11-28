"use client";

import { useState } from "react";

const SMALL = 5; // owner insights never give an exact number below this

/** Page views per week. Point at, tap or tab to a bar to read it. */
export function WeekBars({ weeks }: { weeks: { views: number }[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.views));
  const [pick, setPick] = useState<number | null>(null);
  const describe = (i: number) => {
    const back = weeks.length - 1 - i;
    const views = weeks[i].views < SMALL ? `fewer than ${SMALL} views` : `${weeks[i].views} views`;
    return `${back === 0 ? "Latest week" : `${back} ${back === 1 ? "week" : "weeks"} earlier`}: ${views}`;
  };
  return (
    <div className="space-y-2">
      <div className="flex h-24 items-stretch gap-1" onPointerLeave={() => setPick(null)}>
        {weeks.map((w, i) => (
          <button key={i} type="button" aria-label={describe(i)} onPointerEnter={() => setPick(i)} onFocus={() => setPick(i)} onClick={() => setPick(i)}
            className="flex flex-1 items-end">
            <span className={`grow-y block w-full rounded-t-sm transition-colors ${pick === i ? "bg-blue-ink" : "bg-ink"}`}
              style={{ height: `${(w.views / max) * 100}%`, "--index": i } as React.CSSProperties} />
          </button>
        ))}
      </div>
      <p className="meta" role="status">{pick === null ? "Point at or tap a bar for that week." : describe(pick)}</p>
    </div>
  );
}

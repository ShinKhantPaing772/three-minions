"use client";

import { useState } from "react";

export type Week = { from: string; to: string; views: number | null };

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" });

/** A hidden week's marker: the same height whatever the week held, so it shows nothing about the number. */
const STRIPES = { backgroundImage: "repeating-linear-gradient(135deg, var(--color-edge) 0 3px, transparent 3px 7px)" };

/** Page views per week. Point at, tap or tab to a bar to read it. */
export function WeekBars({ weeks, min }: { weeks: Week[]; min: number }) {
  const shown = weeks.flatMap((w) => (w.views === null ? [] : [w.views]));
  // The top of the scale is the next multiple of 10, so the halfway line is a round number too.
  const top = Math.max(10, Math.ceil(Math.max(0, ...shown) / 10) * 10);
  const [pick, setPick] = useState<number | null>(null);
  const latest = weeks.length - 1;
  const describe = (i: number) => {
    const w = weeks[i];
    const views = w.views === null ? "not enough to show" : `${w.views} or more views`;
    return `${day(w.from)} to ${day(w.to)}${i === latest ? " (latest)" : ""}: ${views}`;
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {/* The scale. The bars' labels say the same to screen readers. */}
        <div aria-hidden="true" className="relative h-40 w-6 shrink-0 text-right text-xs tabular-nums text-muted">
          {[top, top / 2, 0].map((v) => <span key={v} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(v / top) * 100}%` }}>{v}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-40" onPointerLeave={() => setPick(null)}>
            {[1, 0.5, 0].map((at) => <span key={at} aria-hidden="true" className="absolute inset-x-0 border-t border-line" style={{ bottom: `${at * 100}%` }} />)}
            <div className="relative flex h-full items-stretch gap-0.5 sm:gap-1">
              {weeks.map((w, i) => (
                <button key={w.from} type="button" aria-label={describe(i)} onPointerEnter={() => setPick(i)} onFocus={() => setPick(i)} onClick={() => setPick(i)}
                  className="relative flex min-w-0 flex-1 items-end">
                  {w.views === null ? (
                    <span className={`block h-4 w-full rounded-t-sm border border-b-0 ${pick === i ? "border-blue-ink" : "border-edge"}`} style={STRIPES} />
                  ) : (
                    <>
                      <span aria-hidden="true" className="absolute inset-x-0 hidden text-center text-xs font-medium tabular-nums text-ink sm:block"
                        style={{ bottom: `calc(${(w.views / top) * 100}% + 2px)` }}>{w.views}+</span>
                      <span className={`grow-y block w-full rounded-t-sm transition-opacity ${i === latest ? "bg-[#123f5e]" : "bg-blue-ink"} ${pick !== null && pick !== i ? "opacity-50" : ""}`}
                        style={{ height: `${(w.views / top) * 100}%`, "--index": i } as React.CSSProperties} />
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>
          <div aria-hidden="true" className="flex gap-0.5 pt-1 text-xs text-muted sm:gap-1">
            {/* Every fourth week is dated, counting back from the latest. A narrow screen has room for the
                first and latest only. */}
            {weeks.map((w, i) => (
              <span key={w.from} className="relative h-4 min-w-0 flex-1">
                {(latest - i) % 4 === 0 && <span className={`absolute whitespace-nowrap ${i === 0 ? "left-0" : i === latest ? "right-0" : "left-1/2 hidden -translate-x-1/2 sm:inline"}`}>{day(w.from)}</span>}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="meta" role="status">{pick === null ? "Point at or tap a bar for that week. Each date is the day its week starts." : describe(pick)}</p>
      {shown.length < weeks.length && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <span aria-hidden="true" className="inline-block h-3 w-5 shrink-0 rounded-sm border border-edge" style={STRIPES} />
          Not enough to show: fewer than {min} people who agreed to be counted, or fewer than {min} views.
        </p>
      )}
    </div>
  );
}

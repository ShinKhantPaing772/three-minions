"use client";

import { useState } from "react";

/** A weekly trend you can point at. Weeks below the privacy limit are never given as an exact number. */
export function Spark({ values, label, min, large, compact }: { values: number[]; label: string; min: number; large?: boolean; compact?: boolean }) {
  // The large chart is drawn at its own size, so the line and dot keep their weight.
  const w = large ? 640 : 156, h = large ? 130 : 36, max = Math.max(1, ...values), last = values.length - 1;
  const [pick, setPick] = useState<number | null>(null);
  const x = (i: number) => (i / Math.max(1, last)) * w;
  const y = (v: number) => h - (v / max) * (h - 4) - 2;
  const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const at = pick ?? last;
  const when = at === last ? "Latest week" : `${last - at} ${last - at === 1 ? "week" : "weeks"} earlier`;
  const count = values[at] < min ? `fewer than ${min} people` : `${values[at]} people`;
  return (
    <div className="space-y-1">
      <div className={`${large ? "w-full" : "w-fit"} touch-pan-y rounded-sm py-1`} tabIndex={0} role="slider"
        aria-label={`${label}: people per week. Use the arrow keys.`} aria-valuemin={0} aria-valuemax={last} aria-valuenow={at}
        aria-valuetext={`${when}: ${count}`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setPick(Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last))));
        }}
        onPointerLeave={() => setPick(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setPick(Math.max(0, Math.min(last, at + (e.key === "ArrowLeft" ? -1 : 1))));
        }}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className={`overflow-visible ${large ? "h-auto w-full" : ""}`}>
          <polyline points={`0,${h} ${pts} ${w},${h}`} fill="currentColor" opacity="0.08" />
          <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" pathLength={1} className="draw" />
          {pick !== null && <line x1={x(at)} x2={x(at)} y1={0} y2={h} stroke="currentColor" strokeWidth="1" opacity="0.35" />}
          <circle cx={x(at)} cy={y(values[at])} r="3" fill="currentColor" />
        </svg>
      </div>
      <p className="meta">{pick === null ? `People per week, last ${values.length} weeks${compact ? "" : ". Point at the line for detail."}` : `${when}: ${count}`}</p>
    </div>
  );
}

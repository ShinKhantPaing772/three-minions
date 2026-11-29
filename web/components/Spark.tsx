"use client";

import { useState } from "react";

import { printDay } from "@/lib/eventRange";
import type { Gaps } from "@/lib/types";

const short = (iso: string) => printDay(iso, { month: "short", day: "numeric" });

/**
 * A trend line you can point at. Each point counts the people of the few weeks up to it, rounded down.
 * A count under the privacy limit is never sent: its point sits halfway under the limit's line,
 * hollow and joined by dashes, wherever the real number is.
 */
export function Spark({ values, windows, weeks, label, min, max, large }: {
  values: (number | null)[]; windows: Gaps["windows"]; weeks: number; label: string; min: number; max: number; large?: boolean;
}) {
  // Each chart is drawn near its own size, so the line and dots keep their weight.
  const w = large ? 640 : 270, h = large ? 170 : 80, last = values.length - 1;
  const [pick, setPick] = useState<number | null>(null);
  // One scale for every need, so their lines can be compared.
  const top = Math.max(min * 2, max) * 1.1;
  const x = (i: number) => (i / Math.max(1, last)) * w;
  const y = (v: number) => h - (v / top) * (h - 6) - 2;
  const points = values.map((v, i) => ({ x: x(i), y: y(v ?? min / 2), known: v !== null }));
  const line = points.map((p) => `${p.x},${p.y}`).join(" ");
  // Solid where both ends are published numbers, dashed where either is hidden.
  const solid: string[][] = [[]];
  for (const p of points) {
    if (p.known) solid[solid.length - 1].push(`${p.x},${p.y}`);
    else if (solid[solid.length - 1].length) solid.push([]);
  }
  const at = pick ?? last;
  const say = (v: number | null) => (v === null ? `Under ${min}` : `${v}+`);
  const detail = `${weeks} weeks to ${short(windows[at].to)}: ${values[at] === null ? `fewer than ${min}` : `${values[at]} or more`} people`;
  return (
    <div className="w-full space-y-1">
      <div className="w-full cursor-crosshair touch-pan-y rounded-sm py-1 text-blue-ink" tabIndex={0} role="slider"
        aria-label={`${label}: people searching over time. Use the arrow keys.`} aria-valuemin={0} aria-valuemax={last} aria-valuenow={at}
        aria-valuetext={detail}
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
        <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="block h-auto w-full overflow-visible">
          {/* Below this line, numbers stay private. */}
          <rect x="0" y={y(min)} width={w} height={h - y(min)} className="fill-muted" opacity="0.07" />
          <line x1="0" x2={w} y1={y(min)} y2={y(min)} className="stroke-muted" strokeWidth="1" strokeDasharray="2 4" />
          <polygon points={`0,${h} ${line} ${w},${h}`} fill="currentColor" opacity="0.1" />
          {points.slice(1).map((p, i) => (p.known && points[i].known ? null
            : <line key={i} x1={points[i].x} y1={points[i].y} x2={p.x} y2={p.y} stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />))}
          {solid.filter((run) => run.length > 1).map((run) => (
            <polyline key={run[0]} points={run.join(" ")} fill="none" stroke="currentColor" strokeWidth={large ? 2.5 : 2} strokeLinejoin="round" pathLength={1} className="draw" />
          ))}
          {pick !== null && <line x1={x(at)} x2={x(at)} y1={0} y2={h} stroke="currentColor" strokeWidth="1" opacity="0.35" />}
          {/* On the large chart every point shows, so it's clear where the numbers are. */}
          {points.map((p, i) => (large || i === 0 || i === at ? (
            <circle key={i} cx={p.x} cy={p.y} r={i === at ? 5 : 3.5} stroke="currentColor" strokeWidth="1.5" fill={p.known ? "currentColor" : "var(--color-surface)"} />
          ) : null))}
        </svg>
      </div>
      {/* Where the line starts and ends, readable without pointing at it. */}
      <p className="flex justify-between gap-3 text-sm font-medium tabular-nums text-ink">
        <span>{say(values[0])}<span className="block text-xs font-normal text-muted">to {short(windows[0].to)}</span></span>
        <span className="text-right">{say(values[last])}<span className="block text-xs font-normal text-muted">to {short(windows[last].to)}</span></span>
      </p>
      <p className="meta" aria-live="polite">
        {pick !== null ? detail : large ? `People who searched in the ${weeks} weeks up to each point, rounded down. Point at the line for detail. Below the dotted line (${min} people), points are hollow and we don't say how many.`
          : `People searching, ${weeks} weeks at a time`}
      </p>
    </div>
  );
}

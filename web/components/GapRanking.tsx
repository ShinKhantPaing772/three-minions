"use client";

import Link from "next/link";
import { useState } from "react";

import { Icon } from "@/components/Icon";
import { Spark } from "@/components/Spark";
import { gapPath, TREND, type Gap, type Gaps } from "@/lib/types";

type Measure = "people" | "outside";
const pct = (x: number) => Math.round(x * 100);
const MEASURES: Record<Measure, { label: string; value: (g: Gap) => number; unit: (v: number) => string; whole: (gaps: Gap[]) => number }> = {
  people: { label: "Most people searching", value: (g) => g.visitors, unit: () => "people searched", whole: (gaps) => Math.max(1, ...gaps.map((g) => g.visitors)) },
  outside: { label: "Most interest from outside town", value: (g) => pct(g.out_of_town_share ?? 0), unit: () => "from outside Fergie", whole: () => 100 },
};

/** Every need in one column at one width, so they can be compared at a glance. */
export function GapRanking({ gaps, min, windows, weeks }: { gaps: Gap[]; min: number; windows: Gaps["windows"]; weeks: number }) {
  const [measure, setMeasure] = useState<Measure>("people");
  const m = MEASURES[measure];
  const whole = m.whole(gaps);
  const tallest = Math.max(0, ...gaps.flatMap((g) => g.trend_visitors.map((n) => n ?? 0)));
  // Sorting by outside interest needs at least two shares that can be published.
  const canSortOutside = gaps.filter((g) => g.out_of_town_share !== null).length > 1;
  // A hidden share goes last. Ties keep the number of people as the second key.
  const rank = (g: Gap) => (measure === "outside" && g.out_of_town_share === null ? -1 : m.value(g));
  const ordered = [...gaps].sort((a, b) => rank(b) - rank(a) || b.visitors - a.visitors);

  return (
    <div className="space-y-4">
      {canSortOutside && (
        <div role="group" aria-label="Sort the list" className="flex flex-wrap gap-2">
          {(Object.keys(MEASURES) as Measure[]).map((k) => (
            <button key={k} type="button" aria-pressed={measure === k} onClick={() => setMeasure(k)} className={`chip ${measure === k ? "chip-on" : ""}`}>
              {MEASURES[k].label}
            </button>
          ))}
        </div>
      )}
      <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {ordered.map((g, i) => {
          const value = m.value(g);
          const [trend, colour] = TREND[g.trend];
          const share = measure !== "people";
          const unknown = share && g.out_of_town_share === null;
          return (
            <li key={g.key} className="grid gap-x-8 gap-y-4 p-5 sm:p-8 md:grid-cols-[minmax(0,1fr)_18rem]">
              <div className="space-y-3">
                <h2 className="section-title flex gap-3">
                  <span aria-hidden="true" className="w-5 shrink-0 text-muted">{i + 1}</span>
                  <Link href={gapPath(g)} className="hover:underline">{g.label}</Link>
                </h2>
                <div className="space-y-1.5">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-serif text-4xl leading-none text-ink tabular-nums">{unknown ? "Too few to show" : `${value}${share ? "%" : ""}`}</span>
                    <span className="text-sm text-muted">{m.unit(value)}</span>
                  </p>
                  {/* The bar repeats the number above, so screen readers skip it. */}
                  <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-sm bg-bone">
                    <div className="grow-x h-full rounded-sm bg-blue-ink motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${unknown ? 0 : (value / whole) * 100}%` }} />
                  </div>
                </div>
                <p className="text-sm">
                  {[measure !== "people" && `${g.visitors} people searched`, `${pct(g.zero_result_share)}% of searches found nothing`,
                    measure !== "outside" && g.out_of_town_share !== null && `${pct(g.out_of_town_share)}% from outside Fergie`].filter(Boolean).join(" · ")}
                </p>
                {/* A search that finds nothing shows what the listings say, not what every business does. */}
                <p className="text-sm text-muted">
                  No listing we found offers this yet.
                  {g.closest_businesses.length > 0 && <> Related: {g.closest_businesses.map((b, j) => <span key={b.id}>{j ? ", " : ""}<Link href={`/businesses/${b.id}`} className="link">{b.name}</Link></span>)}.</>}
                  {" "}Do you offer it? <Link href="/directory" className="link" aria-label={`Offer ${g.label}? Find your listing to update it`}>Find your listing</Link> and update it.
                </p>
              </div>
              <div className="flex flex-col items-start justify-between gap-3 text-blue-ink md:items-stretch">
                <span className={`tag self-start whitespace-nowrap !tracking-normal ${colour}`}>{trend}</span>
                <Spark values={g.trend_visitors} windows={windows} weeks={weeks} label={g.label} min={min} max={tallest} />
                <Link href={gapPath(g)} className="btn btn-secondary" aria-label={`See the evidence for ${g.label}`}>See the evidence<Icon name="arrow" size={14} /></Link>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

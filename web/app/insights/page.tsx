import type { Metadata } from "next";
import Link from "next/link";

import { serverApi } from "@/lib/api";

export const metadata: Metadata = {
  title: "What Fergie is looking for",
  description: "Things people search for in Fergie and can't find. For anyone thinking of opening a business here.",
};

type Gap = { key: string; label: string; example_queries: string[]; visitors: number; searches: number;
  zero_result_share: number; weekly_visitors: number[]; trend: string; out_of_town_share: number;
  closest_businesses: { id: string; name: string }[] };
type Res = { gaps: Gap[]; hidden_small_signals: number; min_visitors: number; searches_analysed: number;
  period: { from: string; to: string } };

function Spark({ values, label }: { values: number[]; label: string }) {
  const w = 156, h = 36, max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / max) * (h - 4) - 2}`).join(" ");
  const last = pts.split(" ").at(-1)!.split(",");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label}: visitors per week`} className="overflow-visible">
      <polyline points={`0,${h} ${pts} ${w},${h}`} fill="currentColor" opacity="0.08" />
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx={last[0]} cy={last[1]} r="2.5" fill="currentColor" />
    </svg>
  );
}

export default async function Insights() {
  const r = await serverApi<Res>("/insights/gaps");
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <div className="space-y-6">
      <header className="space-y-2 max-w-2xl">
        <h1 className="text-3xl font-semibold">What Fergie is looking for</h1>
        <p>People searched this site for these things and found nothing in town. Each one is a storefront Fergie could fill.</p>
        <p className="text-sm opacity-70">
          From {r.searches_analysed.toLocaleString()} searches, {r.period.from} to {r.period.to}. Only needs searched by at least {r.min_visitors} different
          people who agreed to be counted are shown. {r.hidden_small_signals} smaller signals are kept private.
        </p>
      </header>
      <ol className="grid gap-4 md:grid-cols-2">
        {r.gaps.map((g, i) => (
          <li key={g.key} className="rounded-lg border border-black/10 dark:border-white/15 p-5 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold">{i + 1}. {g.label}</h2>
              <span className="text-xs opacity-70 capitalize">{g.trend}</span>
            </div>
            <dl className="grid grid-cols-3 gap-2 text-sm tabular-nums">
              <div><dt className="text-xs opacity-60">People</dt><dd className="text-lg font-semibold">{g.visitors}</dd></div>
              <div><dt className="text-xs opacity-60">Found nothing</dt><dd className="text-lg font-semibold">{pct(g.zero_result_share)}</dd></div>
              <div><dt className="text-xs opacity-60">From out of town</dt><dd className="text-lg font-semibold">{pct(g.out_of_town_share)}</dd></div>
            </dl>
            <Spark values={g.weekly_visitors} label={g.label} />
            <p className="text-xs opacity-60">People per week, last 13 weeks</p>
            <p className="text-sm">Searched as: {g.example_queries.map((q) => `“${q}”`).join(", ")}</p>
            <p className="text-sm">
              {g.closest_businesses.length
                ? <>Related listings: {g.closest_businesses.map((b, j) => <span key={b.id}>{j ? ", " : ""}<Link href={`/businesses/${b.id}`} className="underline">{b.name}</Link></span>)}. None offers this directly.</>
                : <>No business in Fergie offers this today.</>}
            </p>
          </li>
        ))}
      </ol>
      <p className="text-sm opacity-70 max-w-2xl">
        How this works: we group searches that mean the same thing, count each person once, and never show who searched.
        Thinking of opening one of these? <Link href="/directory" className="underline">See what Fergie already has</Link>.
      </p>
    </div>
  );
}

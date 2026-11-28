import type { Metadata } from "next";
import Link from "next/link";

import { CountUp } from "@/components/CountUp";
import { PageHeader } from "@/components/PageHeader";
import { Spark } from "@/components/Spark";
import { serverApi } from "@/lib/api";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "What Fergie is looking for",
  description: "Things people search for in Fergie and can't find. For anyone thinking of opening a business here.",
  path: "/insights",
});

type Gap = { key: string; label: string; example_queries: string[]; visitors: number; searches: number;
  zero_result_share: number; weekly_visitors: number[]; trend: string; out_of_town_share: number;
  closest_businesses: { id: string; name: string }[] };
type Res = { gaps: Gap[]; hidden_small_signals: number; min_visitors: number; searches_analysed: number;
  period: { from: string; to: string } };

export default async function Insights() {
  const r = await serverApi<Res>("/insights/gaps");
  return (
    <div className="space-y-10">
      <PageHeader eyebrow="For anyone thinking of opening a business" title="What Fergie is looking for">
        <p>People searched this site for these things and found nothing in town. Each one is a storefront Fergie could fill.</p>
        <p className="mt-3 text-sm text-muted">
          From {r.searches_analysed.toLocaleString()} searches, {r.period.from} to {r.period.to}. Only needs searched by at least {r.min_visitors} different
          people who agreed to be counted are shown. {r.hidden_small_signals} smaller signals are kept private.
        </p>
      </PageHeader>
      {/* Wide and narrow cards alternate; the first gap listed gets the wide one. */}
      <ol className="grid gap-4 md:grid-cols-5">
        {r.gaps.map((g, i) => (
          <li key={g.key} data-reveal className={`card space-y-4 sm:p-8 ${i % 4 === 0 || i % 4 === 3 ? "md:col-span-3" : "md:col-span-2"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="section-title">{i + 1}. {g.label}</h2>
              <span className="tag tag-blue">{g.trend}</span>
            </div>
            <dl className="grid grid-cols-3 gap-2 border-y border-line py-3 tabular-nums [&>div]:flex [&>div]:flex-col [&>div]:justify-between">
              <div><dt className="eyebrow">People</dt><dd className="font-serif text-3xl text-ink"><CountUp value={g.visitors} /></dd></div>
              <div><dt className="eyebrow">Found nothing</dt><dd className="font-serif text-3xl text-ink"><CountUp value={Math.round(g.zero_result_share * 100)} suffix="%" /></dd></div>
              <div><dt className="eyebrow">Out of town</dt><dd className="font-serif text-3xl text-ink"><CountUp value={Math.round(g.out_of_town_share * 100)} suffix="%" /></dd></div>
            </dl>
            <div className="space-y-1 text-blue-ink">
              <Spark values={g.weekly_visitors} label={g.label} min={r.min_visitors} />
            </div>
            <p className="text-sm">Searched as: {g.example_queries.map((q) => `“${q}”`).join(", ")}</p>
            <p className="text-sm">
              {g.closest_businesses.length
                ? <>Related listings: {g.closest_businesses.map((b, j) => <span key={b.id}>{j ? ", " : ""}<Link href={`/businesses/${b.id}`} className="link">{b.name}</Link></span>)}. None offers this directly.</>
                : <>No business in Fergie offers this today.</>}
            </p>
          </li>
        ))}
      </ol>
      <p className="empty">
        How this works: we group searches that mean the same thing, count each person once, and never show who searched.
        Thinking of opening one of these? <Link href="/directory" className="link">See what Fergie already has</Link>.
      </p>
    </div>
  );
}

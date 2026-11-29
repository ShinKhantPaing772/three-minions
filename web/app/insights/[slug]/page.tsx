import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { CountUp } from "@/components/CountUp";
import { ShareButton } from "@/components/ShareButton";
import { Spark } from "@/components/Spark";
import { serverApi } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { pageMeta } from "@/lib/site";
import { gapPath, TREND, type Gaps } from "@/lib/types";

/** Only gaps the API already publishes get a page, so needs below the privacy limit stay private. */
async function load(slug: string) {
  const report = await serverApi<Gaps>("/insights/gaps");
  const gap = report.gaps.find((g) => gapPath(g) === `/insights/${slug}`);
  return gap ? { report, gap } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const data = await load((await params).slug);
  if (!data) return { title: "Not found" };
  const { gap } = data;
  return pageMeta({ title: `${gap.label} in Fergie`, path: gapPath(gap),
    description: `${gap.visitors} people searched Fergie's site for this. See the evidence.` });
}

export default async function GapPage({ params }: { params: Promise<{ slug: string }> }) {
  const data = await load((await params).slug);
  if (!data) notFound();
  const { report, gap } = data;
  const others = report.gaps.filter((g) => g.key !== gap.key);
  const [trend, colour] = TREND[gap.trend];
  const tallest = Math.max(0, ...report.gaps.flatMap((g) => g.trend_visitors.map((n) => n ?? 0)));
  const stats: [string, number | null, string, string][] = [
    ["People who searched", gap.visitors, "", "Each person is counted once, and only if they agreed to be counted."],
    ["Searches", gap.searches, "", "Every search for this need, including repeats and visits without consent."],
    ["Found nothing", Math.round(gap.zero_result_share * 100), "%", "Share of those searches that returned no business."],
    ["Out of town", gap.out_of_town_share === null ? null : Math.round(gap.out_of_town_share * 100), "%",
      `Share of the people counted who searched from outside Fergie. Shown only when at least ${report.min_visitors} people were outside and at least ${report.min_visitors} weren't.`],
  ];
  return (
    <article className="mx-auto max-w-4xl space-y-10">
      <BackLink href="/insights">Everything Fergie is looking for</BackLink>
      <header className="space-y-3 border-b border-line pb-8">
        <span className={`tag ${colour}`}>{trend}</span>
        <h1 className="page-title">{gap.label}</h1>
        <p className="lede">People searched Fergie&apos;s site for this, and most searches found nothing.</p>
        <p className="meta">Searches from {dateTime(report.period.from)} to {dateTime(report.period.to)}</p>
      </header>

      <dl className="grid gap-4 tabular-nums sm:grid-cols-2">
        {stats.map(([label, value, suffix, note]) => (
          <div key={label} className="card">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="flex items-center justify-between gap-3 font-serif text-4xl text-ink">
              <span>{value === null ? "Too few to show" : <CountUp value={value} suffix={suffix} />}</span>
              {suffix === "%" && value !== null && <Ring percent={value} />}
            </dd>
            <dd className="meta mt-2">{note}</dd>
          </div>
        ))}
      </dl>

      <section className="card space-y-4">
        <h2 className="section-title">Interest over time</h2>
        <Spark values={gap.trend_visitors} windows={report.windows} weeks={report.window_weeks} label={gap.label} min={report.min_visitors} max={tallest} large />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="section-title">What people typed</h2>
          <ul className="flex flex-wrap gap-2">
            {gap.example_queries.map((q) => <li key={q} className="rounded-md border border-line bg-bone px-3 py-1 text-sm">{q}</li>)}
          </ul>
        </section>
        <section className="card space-y-3">
          <h2 className="section-title">Related in town today</h2>
          {gap.closest_businesses.length ? (
            <>
              <ul className="divide-y divide-line">
                {gap.closest_businesses.map((b) => <li key={b.id} className="py-2"><Link href={`/businesses/${b.id}`} className="link">{b.name}</Link></li>)}
              </ul>
              <p className="meta">These listings are related. We found none that offers this.</p>
            </>
          ) : <p className="text-sm">No listing we found offers this yet.</p>}
          <p className="text-sm">Do you offer it? <Link href="/directory" className="link">Find your listing</Link> and update it.</p>
        </section>
      </div>

      <section className="empty space-y-2">
        <h2 className="card-title">Before you act on this</h2>
        <p>These are searches on this site, not promises to buy. Treat them as a reason to ask around, not as proof that a business would succeed.
          Needs searched by fewer than {report.min_visitors} people who agreed to be counted are never shown.</p>
      </section>

      <ShareButton title={`${gap.label} in Fergie`} />

      {others.length > 0 && (
        <nav aria-label="Other gaps" className="space-y-3 border-t border-line pt-8">
          <h2 className="section-title">Other things Fergie is looking for</h2>
          <ul className="flex flex-wrap gap-2">{others.map((g) => <li key={g.key}><Link href={gapPath(g)} className="chip">{g.label}</Link></li>)}</ul>
        </nav>
      )}
    </article>
  );
}

/** A share as a ring. It repeats the number beside it, so screen readers skip it. */
function Ring({ percent }: { percent: number }) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true" className="h-14 w-14 shrink-0 -rotate-90 text-blue-ink">
      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="5" opacity="0.15" />
      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="5" pathLength={100} strokeDasharray={`${percent} 100`} />
    </svg>
  );
}

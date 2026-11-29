import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { CountUp } from "@/components/CountUp";
import { Icon } from "@/components/Icon";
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
  // The finding in words, following the real share: "every" only when it was every one.
  const nothing = gap.zero_result_share >= 1 ? "Every search found nothing."
    : gap.zero_result_share > 0.5 ? `Most searches (${Math.round(gap.zero_result_share * 100)}%) found nothing.`
    : `${Math.round(gap.zero_result_share * 100)}% of searches found nothing.`;
  // Lower case inside a sentence, but a name that starts with initials, like "EV charger", is left alone.
  const need = /^[A-Z][a-z]/.test(gap.label) ? gap.label[0].toLowerCase() + gap.label.slice(1) : gap.label;
  // The label compares the chart's first and last points, so the sentence names those two stretches.
  const span = (w: { from: string; to: string }) => `${dateTime(w.from)} to ${dateTime(w.to)}`;
  const earlier = report.windows[0], later = report.windows[report.windows.length - 1];
  const meaning = { falling: "Fewer people searched in the later stretch than in the earlier one.", rising: "More people searched in the later stretch than in the earlier one.",
    steady: "The published figures show no clear change between the two.", unclear: "The figures are too small to compare." }[gap.trend];
  const tallest = Math.max(0, ...report.gaps.flatMap((g) => g.trend_visitors.map((n) => n ?? 0)));
  // Each figure has its own colour and drawing, so its title is found at a glance.
  const stats: { label: string; tone: string; icon: React.ComponentProps<typeof Icon>["name"]; value: number | null; suffix: string; note: string }[] = [
    { label: "People who searched", tone: "tone-blue", icon: "people", value: gap.visitors, suffix: "",
      note: "Each person counted once, with their consent." },
    { label: "Searches", tone: "tone-purple", icon: "search", value: gap.searches, suffix: "",
      note: "Repeat searches are included." },
    { label: "Found nothing", tone: "tone-brown", icon: "cross", value: Math.round(gap.zero_result_share * 100), suffix: "%",
      note: "Searches that showed no business." },
    { label: "Out of town", tone: "tone-teal", icon: "pin", value: gap.out_of_town_share === null ? null : Math.round(gap.out_of_town_share * 100), suffix: "%",
      note: gap.out_of_town_share === null ? "Hidden to protect small groups." : "People counted who searched from outside Fergie." },
  ];
  return (
    <article className="space-y-10">
      <BackLink href="/insights">Everything Fergie is looking for</BackLink>
      <header className="space-y-3 border-b border-line pb-8">
        <h1 className="page-title">{gap.label}</h1>
        {/* The main finding first, in one line a reader can repeat. */}
        <p className="max-w-3xl text-xl leading-snug text-ink sm:text-2xl">
          <strong className="font-semibold">{gap.visitors} people searched for &ldquo;{need}&rdquo;</strong> on Fergie&apos;s site. {nothing}
        </p>
        <p className="meta">Searches from {dateTime(report.period.from)} to {dateTime(report.period.to)}</p>
      </header>

      <dl className="grid gap-4 tabular-nums sm:grid-cols-2">
        {stats.map(({ label, tone, icon, value, suffix, note }) => (
          <div key={label} className={`${tone} card space-y-2 !border-t-4 !border-t-[var(--kind-ink)]`}>
            <dt className="flex items-center gap-2.5 text-base font-semibold leading-snug text-[var(--kind-ink)]">
              <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--kind-wash)]"><Icon name={icon} size={18} /></span>
              {label}
            </dt>
            <dd className="flex items-center justify-between gap-3 font-serif text-4xl text-ink">
              <span className={value === null ? "text-2xl" : ""}>{value === null ? "Too few to show" : <CountUp value={value} suffix={suffix} />}</span>
              {suffix === "%" && value !== null && <Ring percent={value} />}
            </dd>
            <dd className="text-sm text-body">{note}</dd>
          </div>
        ))}
      </dl>

      {/* The full rules, for anyone who wants them. The browser's own fold works without JavaScript. */}
      <details className="!mt-4 rounded-xl border border-line bg-bone px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium text-ink">How we count</summary>
        <ul className="max-w-3xl list-disc space-y-1.5 pl-5 pt-3">
          <li>People are counted once each, and only if they agreed to be counted.</li>
          <li>The number of searches and the share that found nothing include every search, with repeats and visits without consent.</li>
          <li>A need is shown only once at least {report.min_visitors} people who agreed to be counted have searched for it.</li>
          <li>The share from outside Fergie is a share of the people counted. It shows only when at least {report.min_visitors} were outside and at least {report.min_visitors} weren&apos;t.</li>
        </ul>
      </details>

      <section className="card space-y-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="section-title">Interest over time</h2>
            <span className={`tag ${colour}`}>{trend}</span>
          </div>
          {/* What the label compares, right beside it, so it isn't read as a warning. */}
          <p className="max-w-3xl text-sm">{meaning} This compares {span(earlier)} with {span(later)}.</p>
        </div>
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
        <p>These are searches on this site, not promises to buy. Treat them as a reason to ask around, not as proof that a business would succeed.</p>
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
    <svg viewBox="0 0 36 36" aria-hidden="true" className="h-14 w-14 shrink-0 -rotate-90 text-[var(--kind-ink)]">
      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="5" opacity="0.15" />
      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="5" pathLength={100} strokeDasharray={`${percent} 100`} />
    </svg>
  );
}

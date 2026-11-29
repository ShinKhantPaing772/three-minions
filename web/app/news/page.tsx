import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { host, refHref, type News, type Ref, type Story } from "@/lib/community";
import { dateTime } from "@/lib/format";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Local news",
  description: "Headlines from Fergie's newspaper, radio station and county news site, each linking to the full story.",
  path: "/news",
});

/** "2026-11" as "November 2026", without moving it to another month in any time zone. */
const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-CA", { month: "long", year: "numeric", timeZone: "UTC" });

function Named({ r }: { r: Ref }) {
  const href = refHref(r);
  return href ? <Link href={href} className="link">{r.name}</Link> : <>{r.name}</>;
}

function Names({ label, refs }: { label: string; refs: Ref[] }) {
  if (!refs.length) return null;
  return (
    <span>
      {label}:{" "}
      {refs.map((r, i) => <span key={`${r.kind}:${r.id}`}>{i ? ", " : ""}<Named r={r} /></span>)}
    </span>
  );
}

function Item({ s }: { s: Story }) {
  return (
    <li data-reveal className="card space-y-2">
      <p className="eyebrow">{s.outlet.name} · {dateTime(s.published)}{s.section ? ` · ${s.section}` : ""}</p>
      <h3 className="card-title"><a href={s.url} rel="noopener" className="hover:underline">{s.headline}</a></h3>
      {s.summary && <p className="text-sm">{s.summary}</p>}
      {(s.about || s.mentions.length > 0) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <Names label="About" refs={s.about ? [s.about] : []} />
          <Names label="Mentions" refs={s.mentions} />
        </p>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 pt-1">
        <p className="meta">{s.byline ? `By ${s.byline}` : `From ${s.outlet.name}`}</p>
        <a href={s.url} rel="noopener" className="more inline-flex items-center gap-1.5 text-sm font-medium text-ink hover:underline">
          Read it at {s.outlet.name}<span className="nudge"><Icon name="arrow" size={14} /></span>
        </a>
      </div>
    </li>
  );
}

export default async function LocalNews() {
  const { outlets, stories } = await serverApi<News>("/news");
  // Stories arrive newest first, so each month's list keeps that order.
  const months = new Map<string, Story[]>();
  for (const s of stories) {
    const ym = s.published.slice(0, 7);
    months.set(ym, [...(months.get(ym) ?? []), s]);
  }
  return (
    <div className="mx-auto max-w-3xl space-y-12">
      <PageHeader eyebrow="From local outlets" title="Local news">
        <p>
          Headlines from the people who report on Fergie. Each story lives on its outlet&apos;s own site: we show the
          headline and a short summary, and link you there for the rest.
        </p>
      </PageHeader>

      <section className="space-y-4" aria-labelledby="outlets">
        <h2 id="outlets" className="section-title">Where the news comes from</h2>
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {outlets.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 sm:px-6">
              <div className="min-w-0">
                <h3 className="card-title">{o.name}</h3>
                <p className="meta">{o.kind ? `${o.kind} · ` : ""}{o.stories} {o.stories === 1 ? "story" : "stories"} listed here</p>
              </div>
              {o.website && (
                <a href={o.website} rel="noopener" className="btn btn-secondary max-w-full">
                  <Icon name="globe" /><span className="truncate">{host(o.website)}</span>
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>

      {stories.length ? [...months].map(([ym, list]) => (
        <section key={ym} className="space-y-4">
          <h2 className="section-title">{monthName(ym)}</h2>
          <ul className="space-y-3">{list.map((s) => <Item key={s.id} s={s} />)}</ul>
        </section>
      )) : <p className="empty">No local stories yet.</p>}
    </div>
  );
}

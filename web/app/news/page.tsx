import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/Icon";
import { ListSearch } from "@/components/ListSearch";
import { PageHeader } from "@/components/PageHeader";
import { SourceIcon, sourceLook } from "@/components/SourceTag";
import { serverApi } from "@/lib/api";
import { host, refHref, type News, type Ref, type Story } from "@/lib/community";
import { dateTime } from "@/lib/format";
import { readSearch, saysAll } from "@/lib/search";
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

/** "2026-11" as "November", with the year too when the stories span more than one. Written in full, as a
 *  short form beside a number, like "Aug 2", reads as a day. */
const filterMonth = (ym: string, withYear: boolean) =>
  new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-CA", { month: "long", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });

function Item({ s, kind, index }: { s: Story; kind?: string | null; index: number }) {
  return (
    <li className={`source-${sourceLook(kind).key} card kind-card rise space-y-2`} style={{ "--index": Math.min(index, 6) } as React.CSSProperties}>
      {/* The outlet's name is always written, so nothing depends on its colour. */}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="kind-tag"><SourceIcon kind={kind} />{s.outlet.name}</span>
        <span className="eyebrow">{dateTime(s.published)}{s.section ? ` · ${s.section}` : ""}</span>
      </p>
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

/** One filter button, with the number of stories it would show written underneath in words, so it can't
 *  be taken for a date. It keeps your place on the page. */
function Choice({ href, on, count, look, children }: { href: string; on: boolean; count: number; look?: string; children: React.ReactNode }) {
  return (
    <Link href={href} scroll={false} aria-current={on ? "true" : undefined}
      className={`chip flex-col !items-start !gap-0 !py-1.5 ${look ? `kind-filter source-${look}` : ""} ${on ? "chip-on" : ""} ${count === 0 && !on ? "opacity-60" : ""}`}>
      <span className="flex items-center gap-1.5 font-medium">{children}</span>
      <span className="text-xs tabular-nums opacity-70">{count} {count === 1 ? "story" : "stories"}</span>
    </Link>
  );
}

export default async function LocalNews({ searchParams }: { searchParams: Promise<{ month?: string; outlet?: string; q?: string }> }) {
  const sp = await searchParams;
  const { outlets, stories } = await serverApi<News>("/news");
  const allMonths = [...new Set(stories.map((s) => s.published.slice(0, 7)))]; // newest first, like the stories
  // A month or outlet we don't have, say from an old link, counts as no choice.
  const month = allMonths.find((m) => m === sp.month);
  const outlet = outlets.find((o) => o.id === sp.outlet);
  const inMonth = (s: Story, m?: string) => !m || s.published.startsWith(m);
  const fromOutlet = (s: Story, id?: string) => !id || s.outlet.id === id;
  const q = readSearch(sp.q);
  const found = q ? stories.filter((s) => saysAll(q, s.headline, s.summary, s.section, s.outlet.name, s.byline, s.about?.name, ...s.mentions.map((r) => r.name))) : stories;
  const shown = found.filter((s) => inMonth(s, month) && fromOutlet(s, outlet?.id));
  // Each button counts what it would show alongside the other choice and the words searched.
  const countMonth = (m?: string) => found.filter((s) => inMonth(s, m) && fromOutlet(s, outlet?.id)).length;
  const countOutlet = (id?: string) => found.filter((s) => inMonth(s, month) && fromOutlet(s, id)).length;
  // The choices live in the address, so they can be shared and work without JavaScript.
  const link = (m?: string, o?: string, words = q) => {
    const query = new URLSearchParams({ ...(m ? { month: m } : {}), ...(o ? { outlet: o } : {}), ...(words ? { q: words } : {}) }).toString();
    return query ? `/news?${query}` : "/news";
  };
  const years = new Set(allMonths.map((m) => m.slice(0, 4))).size > 1;
  const kinds = new Map(outlets.map((o) => [o.id, o.kind]));

  // Stories arrive newest first, so each month's list keeps that order.
  const months = new Map<string, Story[]>();
  for (const s of shown) {
    const ym = s.published.slice(0, 7);
    months.set(ym, [...(months.get(ym) ?? []), s]);
  }
  return (
    <div className="space-y-10">
      <PageHeader eyebrow="From local outlets" title="Local news">
        <p>
          Headlines from the people who report on Fergie. Each story lives on its outlet&apos;s own site: we show the
          headline and a short summary, and link you there for the rest.
        </p>
      </PageHeader>

      {stories.length > 0 && (
        <div className="space-y-4">
          <ListSearch action="/news" label="Search headlines and summaries" placeholder="Try bridge, library or market" q={q} keep={{ month, outlet: outlet?.id }} clearHref={link(month, outlet?.id, "")} />
          <nav aria-label="Filter by month" className="space-y-1.5">
            <p className="eyebrow" aria-hidden="true">Month</p>
            <div className="flex flex-wrap gap-2">
              <Choice href={link(undefined, outlet?.id)} on={!month} count={countMonth()}>All months</Choice>
              {allMonths.map((m) => <Choice key={m} href={link(m, outlet?.id)} on={month === m} count={countMonth(m)}>{filterMonth(m, years)}</Choice>)}
            </div>
          </nav>
          <nav aria-label="Filter by source" className="space-y-1.5">
            <p className="eyebrow" aria-hidden="true">Source</p>
            <div className="flex flex-wrap gap-2">
              <Choice href={link(month)} on={!outlet} count={countOutlet()}>All sources</Choice>
              {outlets.map((o) => (
                <Choice key={o.id} href={link(month, o.id)} on={outlet?.id === o.id} count={countOutlet(o.id)} look={sourceLook(o.kind).key}>
                  <SourceIcon kind={o.kind} />{o.name}
                </Choice>
              ))}
            </div>
          </nav>
          <p className="meta" role="status">
            Showing {shown.length} of {stories.length} {stories.length === 1 ? "story" : "stories"} · newest first
            {(month || outlet) && <> · <Link href="/news" scroll={false} className="link">Clear filters</Link></>}
          </p>
        </div>
      )}

      {shown.length ? [...months].map(([ym, list]) => (
        <section key={ym} className="space-y-4">
          <h2 className="section-title">{monthName(ym)}</h2>
          <ul className="space-y-3">{list.map((s, i) => <Item key={s.id} s={s} kind={kinds.get(s.outlet.id)} index={i} />)}</ul>
        </section>
      )) : q ? (
        <p className="empty">
          We couldn&apos;t find a story about &ldquo;<span className="break-words">{q}</span>&rdquo;{month || outlet ? " with these filters" : ""}. We only search headlines and short summaries, not the full stories.{" "}
          <Link href="/news" className="link">See all the news</Link>
        </p>
      ) : stories.length ? (
        <p className="empty">
          No stories from {outlet?.name ?? "any source"}{month ? ` in ${monthName(month)}` : ""} are listed here.{" "}
          <Link href="/news" className="link">Clear filters</Link>
        </p>
      ) : <p className="empty">No local stories yet.</p>}

      {/* After the stories, so the news comes first. */}
      <section className="space-y-3 border-t border-line pt-8" aria-labelledby="outlets">
        <h2 id="outlets" className="section-title">Where the news comes from</h2>
        <ul className="space-y-2">
          {outlets.map((o) => (
            <li key={o.id} className={`source-${sourceLook(o.kind).key} kind-filter flex flex-wrap items-center gap-x-3 gap-y-1 text-sm`}>
              <SourceIcon kind={o.kind} />
              <span className="font-medium text-ink">{o.name}</span>
              {o.kind && <span className="meta">{o.kind}</span>}
              {o.website && <a href={o.website} rel="noopener" className="tap link max-w-full truncate">{host(o.website)}</a>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

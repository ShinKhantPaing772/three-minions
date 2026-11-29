"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { CountUp } from "@/components/CountUp";
import { dateTime } from "@/lib/format";
import { RoleGate } from "@/components/RoleGate";
import { Breakdown, Stat, topSearches } from "@/components/OwnerCharts";
import { WeekBars, type Week } from "@/components/WeekBars";
import { api } from "@/lib/api";

type Ins = { period?: { from: string; to: string } | null; weeks: Week[];
  totals: { views: number | null; contact_clicks: number | null; contact_rate: number | null };
  contacts: Record<string, number>; how_found: Record<string, number>; regions: Record<string, number>;
  searches: Record<string, number>; privacy: string; min_people: number; count_step: number; sample_ends?: string | null;
  /** People following the page, or null when fewer than 5. */
  followers?: number | null };

/** A headline figure, or a plain "not enough" where it can't be shown. */
const Figure = ({ value, suffix }: { value: number | null; suffix: string }) =>
  value === null ? <span className="font-sans text-base text-muted">Not enough to show</span> : <CountUp value={value} suffix={suffix} />;

function Owner() {
  const [mine, setMine] = useState<{ id: string; name: string }[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [ins, setIns] = useState<Ins | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ id: string; name: string }[]>("/owner/businesses").then((m) => { setMine(m); setSel(m[0]?.id ?? null); }).catch((e) => setError(e.message)); }, []);
  useEffect(() => { if (sel) { setIns(null); api<Ins>(`/owner/businesses/${sel}/insights`).then(setIns).catch((e) => setError(e.message)); } }, [sel]);

  if (error) return <p role="alert">{error}</p>;
  if (!mine) return <p className="meta">Loading…</p>;
  if (!mine.length) return <p className="empty">You don&apos;t have a verified business yet. Find yours in the <Link href="/directory" className="link">directory</Link> and claim it.</p>;
  return (
    <div className="space-y-8">
      <div className="rise flex flex-wrap items-center gap-4 border-b border-line pb-8">
        <h1 className="page-title w-full">Your business this season</h1>
        {mine.length > 1 && (
          <select aria-label="Business" value={sel ?? ""} onChange={(e) => setSel(e.target.value)} className="field !w-auto">
            {mine.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <Link href={`/businesses/${sel}`} className="btn btn-secondary">View and edit your page</Link>
      </div>
      {!ins ? <p className="meta">Loading insights…</p> : (
        <>
          <p className="text-sm text-muted">
            Figures are rounded down to a multiple of {ins.count_step}, so &ldquo;75+&rdquo; means 75 or more. Your follower total is exact.
          </p>
          {/* Said whenever the latest weeks reach past the sample data, whoever is looking. */}
          {ins.period && ins.sample_ends && ins.period.to > ins.sample_ends && (
            <p role="note" className="rounded-lg bg-yellow-wash px-4 py-3 text-sm text-yellow-ink">
              <strong className="font-semibold">Recent figures include live activity.</strong> The supplied sample data ends on {dateTime(ins.sample_ends)}.
              Visits after that were recorded by this site as people used it, including anyone trying it out, so don&apos;t read a change there as a change in business.
            </p>
          )}
          <dl className="grid gap-4 tabular-nums sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Page views" tone="tone-blue" icon="search"><Figure value={ins.totals.views} suffix="+" /></Stat>
            <Stat label="Calls, visits, bookings" tone="tone-green" icon="phone"><Figure value={ins.totals.contact_clicks} suffix="+" /></Stat>
            <Stat label="Views that led to contact" tone="tone-purple" icon="arrow">
              {ins.totals.contact_rate !== null && <span className="font-sans text-base text-muted">about </span>}
              <Figure value={ins.totals.contact_rate === null ? null : Math.round(ins.totals.contact_rate * 100)} suffix="%" />
            </Stat>
            <Stat label="People following your page" tone="tone-teal" icon="people" note="Only you see this. Who follows isn&apos;t shown.">
              {ins.followers != null ? <CountUp value={ins.followers} /> : <span className="font-sans text-base text-muted">Fewer than {ins.min_people}</span>}
            </Stat>
          </dl>
          {topSearches(ins.searches) && <p className="tone-blue rounded-lg bg-[var(--kind-wash)] px-4 py-3 text-base font-medium text-[var(--kind-ink)]">{topSearches(ins.searches)}</p>}
          {ins.weeks.length > 0 && (
            <section className="card space-y-4">
              <h2 className="section-title">Views per week</h2>
              <WeekBars weeks={ins.weeks} min={ins.min_people} />
              <p className="meta">{dateTime(ins.period?.from)} to {dateTime(ins.period?.to)}</p>
            </section>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <Breakdown title="How people reach you" tone="tone-green" icon="phone" data={ins.contacts} whole={ins.totals.contact_clicks} of="all calls, visits and bookings" />
            <Breakdown title="How they found your page" tone="tone-purple" icon="search" data={ins.how_found} whole={ins.totals.views} of="all page views" />
            <Breakdown title="What they searched first" tone="tone-blue" icon="search" data={ins.searches} />
            <Breakdown title="Where they're from" tone="tone-teal" icon="pin" data={ins.regions} whole={ins.totals.views} of="all page views" />
          </div>
          <p className="meta">{ins.privacy} You see the town, never individual people.</p>
        </>
      )}
    </div>
  );
}

export default function OwnerPage() {
  return <RoleGate allow={(u) => u.owned_businesses.length > 0 || u.is_admin}><Owner /></RoleGate>;
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { CountUp } from "@/components/CountUp";
import { dateTime } from "@/lib/format";
import { RoleGate } from "@/components/RoleGate";
import { WeekBars } from "@/components/WeekBars";
import { api } from "@/lib/api";

type Ins = { period?: { from: string; to: string }; weeks: { views: number; contacts: number }[];
  totals: { views?: number; contact_clicks?: number; contact_rate?: number };
  contacts: Record<string, number>; how_found: Record<string, number>; regions: Record<string, number>;
  searches: Record<string, number>; privacy?: string;
  /** People following the page, or null when fewer than 5. */
  followers?: number | null };

const NAMES: Record<string, string> = { call: "Calls", directions: "Directions", website: "Website visits", booking: "Bookings",
  search_engine: "Search engines", direct: "Typed the address", social: "Social media", ai_assistant: "AI assistants",
  qr: "QR code in a window", fergie: "Fergie", nearby: "Nearby towns", elsewhere: "Further away", unknown: "Unknown", other: "Other" };

function Bars({ title, data }: { title: string; data: Record<string, number> }) {
  const max = Math.max(1, ...Object.values(data));
  const rows = Object.entries(data);
  return (
    <section className="card space-y-4">
      <h2 className="section-title">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted">Not enough visits yet to show this without identifying anyone.</p> :
        <ul className="space-y-2 text-sm">
          {rows.map(([k, v]) => (
            <li key={k} className="grid grid-cols-[minmax(0,8rem)_1fr_2.5rem] items-center gap-2">
              <span className="truncate">{NAMES[k] ?? k}</span>
              <span className="grow-x h-1.5 rounded-sm bg-ink" style={{ width: `${(v / max) * 100}%` }} />
              <span className="text-right tabular-nums">{v}</span>
            </li>
          ))}
        </ul>}
    </section>
  );
}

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
          <dl className="grid gap-4 tabular-nums sm:grid-cols-2 lg:grid-cols-4">
            <div className="card"><dt className="eyebrow">Page views</dt><dd className="font-serif text-4xl text-ink"><CountUp value={ins.totals.views ?? 0} /></dd></div>
            <div className="card"><dt className="eyebrow">Calls, visits, bookings</dt><dd className="font-serif text-4xl text-ink"><CountUp value={ins.totals.contact_clicks ?? 0} /></dd></div>
            <div className="card"><dt className="eyebrow">Views that led to contact</dt><dd className="font-serif text-4xl text-ink"><CountUp value={Math.round((ins.totals.contact_rate ?? 0) * 100)} suffix="%" /></dd></div>
            <div className="card">
              <dt className="eyebrow">People following your page</dt>
              <dd className="font-serif text-4xl text-ink">{ins.followers != null ? <CountUp value={ins.followers} /> : <span className="text-2xl text-muted">Fewer than 5</span>}</dd>
              <dd className="meta mt-1">Only you see this. Who follows isn&apos;t shown.</dd>
            </div>
          </dl>
          <section className="card space-y-4">
            <h2 className="section-title">Views per week</h2>
            <WeekBars weeks={ins.weeks} />
            <p className="meta">{dateTime(ins.period?.from)} to {dateTime(ins.period?.to)}</p>
          </section>
          <div className="grid gap-4 md:grid-cols-2">
            <Bars title="How people reach you" data={ins.contacts} />
            <Bars title="How they found your page" data={ins.how_found} />
            <Bars title="What they searched first" data={ins.searches} />
            <Bars title="Where they're from" data={ins.regions} />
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

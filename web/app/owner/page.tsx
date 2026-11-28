"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { RoleGate } from "@/components/RoleGate";
import { api } from "@/lib/api";

type Ins = { period?: { from: string; to: string }; weeks: { views: number; contacts: number }[];
  totals: { views?: number; contact_clicks?: number; contact_rate?: number };
  contacts: Record<string, number>; how_found: Record<string, number>; regions: Record<string, number>;
  searches: Record<string, number>; privacy?: string };

const NAMES: Record<string, string> = { call: "Calls", directions: "Directions", website: "Website visits", booking: "Bookings",
  search_engine: "Search engines", direct: "Typed the address", social: "Social media", ai_assistant: "AI assistants",
  qr: "QR code in a window", fergie: "Fergie", nearby: "Nearby towns", elsewhere: "Further away", unknown: "Unknown", other: "Other" };

function Bars({ title, data }: { title: string; data: Record<string, number> }) {
  const max = Math.max(1, ...Object.values(data));
  const rows = Object.entries(data);
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm opacity-70">Not enough visits yet to show this without identifying anyone.</p> :
        <ul className="space-y-1 text-sm">
          {rows.map(([k, v]) => (
            <li key={k} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-2">
              <span className="truncate">{NAMES[k] ?? k}</span>
              <span className="h-2 rounded bg-foreground/70" style={{ width: `${(v / max) * 100}%` }} />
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
  if (!mine) return <p className="opacity-70">Loading…</p>;
  if (!mine.length) return <p>You don&apos;t have a verified business yet. Find yours in the <Link href="/directory" className="underline">directory</Link> and claim it.</p>;
  const maxW = Math.max(1, ...(ins?.weeks.map((w) => w.views) ?? [1]));
  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">Your business this season</h1>
        {mine.length > 1 && (
          <select aria-label="Business" value={sel ?? ""} onChange={(e) => setSel(e.target.value)} className="rounded-md border bg-transparent px-2 py-1">
            {mine.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <Link href={`/businesses/${sel}`} className="underline text-sm">View and edit your page</Link>
      </div>
      {!ins ? <p className="opacity-70">Loading insights…</p> : (
        <>
          <dl className="grid grid-cols-3 gap-4 tabular-nums">
            <div><dt className="text-xs opacity-60">Page views</dt><dd className="text-2xl font-semibold">{ins.totals.views ?? 0}</dd></div>
            <div><dt className="text-xs opacity-60">Calls, visits, bookings</dt><dd className="text-2xl font-semibold">{ins.totals.contact_clicks ?? 0}</dd></div>
            <div><dt className="text-xs opacity-60">Views that led to contact</dt><dd className="text-2xl font-semibold">{Math.round((ins.totals.contact_rate ?? 0) * 100)}%</dd></div>
          </dl>
          <section>
            <h2 className="font-semibold">Views per week</h2>
            <div className="flex h-24 items-end gap-1" role="img" aria-label="Page views per week, last 13 weeks">
              {ins.weeks.map((w, i) => <div key={i} className="flex-1 rounded-t bg-foreground/70" style={{ height: `${(w.views / maxW) * 100}%` }} title={`${w.views} views`} />)}
            </div>
            <p className="text-xs opacity-60">{ins.period?.from} to {ins.period?.to}</p>
          </section>
          <div className="grid gap-6 md:grid-cols-2">
            <Bars title="How people reach you" data={ins.contacts} />
            <Bars title="How they found your page" data={ins.how_found} />
            <Bars title="What they searched first" data={ins.searches} />
            <Bars title="Where they're from" data={ins.regions} />
          </div>
          <p className="text-xs opacity-70">{ins.privacy} You see the town, never individual people.</p>
        </>
      )}
    </div>
  );
}

export default function OwnerPage() {
  return <RoleGate allow={(u) => u.owned_businesses.length > 0 || u.is_admin}><Owner /></RoleGate>;
}

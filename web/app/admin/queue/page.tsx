"use client";

import Link from "next/link";

import { PageHeader } from "@/components/PageHeader";
import { RoleGate } from "@/components/RoleGate";
import { useQueue } from "@/components/useQueue";
import { askFor, sectionFor, SECTIONS, waiting, type Item } from "@/lib/queue";

const href = (it: Item) => `/admin/queue/${sectionFor(it.kind)?.slug}#${it.id}`;

function Overview() {
  const { items, error, load } = useQueue();
  if (error) return <p role="alert" className="empty">{error} <button className="link" onClick={load}>Retry</button></p>;
  if (!items) return <p className="meta" role="status">Loading the queue…</p>;
  const urgent = items.filter((i) => i.urgent);
  const late = items.filter((i) => i.overdue).length;
  const target = items[0]?.target_days;
  const of = (kind: string) => items.filter((i) => i.kind === kind);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader eyebrow="Admin" title="Review queue">
        <p>{items.length ? `${items.length} ${items.length === 1 ? "thing is" : "things are"} waiting. Choose a section to work through.` : "Nothing waiting. Nice work."}</p>
        {late > 0 && <p><span className="tag tag-yellow mr-2">{late} overdue</span><span className="text-base">Waiting more than {target} days.</span></p>}
      </PageHeader>

      {urgent.length > 0 && (
        <section aria-labelledby="first-title" className="space-y-3 rounded-xl border-2 border-red-ink/30 bg-red-wash p-4 sm:p-5">
          <h2 id="first-title" className="section-title">Start here: {urgent.length} urgent</h2>
          <p className="text-sm text-ink">These affect what people see right now, or may expose someone&apos;s private details.</p>
          <ul className="space-y-2">
            {urgent.map((it) => (
              <li key={it.id}>
                <Link href={href(it)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-4 py-3 transition-colors hover:border-edge">
                  <span className="min-w-0"><span className="block text-sm text-muted">{askFor(it).tag}</span><span className="block font-medium text-ink">{askFor(it).question}</span></span>
                  <span className="link text-sm">Review</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="sections-title" className="space-y-3">
        <h2 id="sections-title" className="section-title">Sections</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {SECTIONS.map((s) => {
            const list = of(s.kind);
            const oldest = Math.max(-1, ...list.map((i) => waiting(i)?.days ?? -1));
            const hot = list.filter((i) => i.urgent).length;
            const behind = list.filter((i) => i.overdue).length;
            return (
              <li key={s.slug}>
                <Link href={`/admin/queue/${s.slug}`} className={`card-hover flex h-full gap-4 rounded-xl border border-line p-4 ${list.length ? "bg-surface" : "bg-canvas"}`}>
                  <span className={`flex size-12 shrink-0 items-center justify-center rounded-lg font-serif text-2xl tabular-nums ${list.length ? "bg-ink text-white" : "bg-bone text-muted"}`}>{list.length}</span>
                  <span className="min-w-0 space-y-1">
                    <span className="flex flex-wrap items-center gap-2"><span className="font-medium text-ink">{s.name}</span>{hot > 0 && <span className="tag tag-red">{hot} urgent</span>}{behind > 0 && <span className="tag tag-yellow">{behind} overdue</span>}</span>
                    <span className="block text-sm">{s.decide}</span>
                    <span className="block text-sm text-muted">{!list.length ? "Nothing waiting" : oldest < 0 ? "Waiting for review" : oldest === 0 ? "All sent today" : `Oldest has waited ${oldest} ${oldest === 1 ? "day" : "days"}`}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="meta">Business claims, new businesses, suggested edits, reports, shoutouts, new posts and events wait here. A verified owner&apos;s edits to their own business go live without review. Cancelling, postponing or removing an event happens at once and is checked here afterwards.</p>
    </div>
  );
}

export default function QueuePage() {
  return <RoleGate allow={(u) => u.is_admin}><Overview /></RoleGate>;
}

"use client";

import { notFound, useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { BackLink } from "@/components/BackLink";
import { QueueBook } from "@/components/QueueBook";
import { RoleGate } from "@/components/RoleGate";
import { useQueue } from "@/components/useQueue";
import { api } from "@/lib/api";
import { SECTIONS, type Section } from "@/lib/queue";

function SectionQueue({ section }: { section: Section }) {
  const router = useRouter();
  const { items, setItems, error, load } = useQueue();
  // Names for organizers, so a card says "Bannock Bakehouse" and not an ID.
  const [organizers, setOrganizers] = useState<Record<string, string>>({});
  useEffect(() => {
    api<{ organizers: { kind: string; id: string; name: string }[] }>("/event-organizers")
      .then((r) => setOrganizers(Object.fromEntries(r.organizers.map((o) => [`${o.kind}:${o.id}`, o.name])))).catch(() => {});
  }, []);

  return (
    // A short heading, so a whole page of the book fits on the screen.
    <div className="review-book mx-auto max-w-5xl space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <BackLink href="/admin/queue">Review queue</BackLink>
        <h1 className="section-title">{section.name}</h1>
        <details className="text-sm open:order-last open:w-full">
          <summary className="w-fit cursor-pointer font-medium text-blue-ink">Before you decide</summary>
          <p className="mt-2 text-ink">{section.decide}</p>
          <ul className="mt-2 list-disc space-y-1 rounded-xl bg-blue-wash py-3 pl-8 pr-4 text-ink">{section.check.map((c) => <li key={c}>{c}</li>)}</ul>
        </details>
        <select aria-label="Go to another section" className="field !w-full sm:!ml-auto sm:!w-auto" value={section.slug}
          onChange={(e) => router.push(`/admin/queue/${e.target.value}`)}>
          {SECTIONS.map((s) => {
            const count = items?.filter((i) => i.kind === s.kind).length;
            return <option key={s.slug} value={s.slug}>{s.name}{count ? ` (${count} waiting)` : ""}</option>;
          })}
        </select>
      </div>
      {error ? <p role="alert" className="empty">{error} <button className="link" onClick={load}>Retry</button></p>
        : !items ? <p className="meta" role="status">Loading…</p>
        : <QueueBook section={section} organizers={organizers} pending={items.filter((i) => i.kind === section.kind)}
            onDecided={(id) => setItems((now) => now?.filter((x) => x.id !== id) ?? now)} />}
    </div>
  );
}

export default function QueueSectionPage() {
  const { section } = useParams<{ section: string }>();
  const found = SECTIONS.find((s) => s.slug === section);
  if (!found) notFound();
  // Keyed, so moving between sections starts clean.
  return <RoleGate allow={(u) => u.is_admin}><SectionQueue key={found.slug} section={found} /></RoleGate>;
}

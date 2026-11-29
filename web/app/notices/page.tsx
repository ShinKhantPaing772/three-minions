import type { Metadata } from "next";
import Link from "next/link";

import { ListSearch } from "@/components/ListSearch";
import { NewNotice, NoticeEditLink } from "@/components/NoticeEditor";
import { NoticeMap } from "@/components/NoticeMap";
import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { noticeTitle } from "@/lib/notices";
import { readSearch } from "@/lib/search";
import type { Notice } from "@/lib/types";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Notices", description: "Official notices from the Town of Fergie: closures, outages, water and parking.", path: "/notices" });

type Phase = "live" | "upcoming" | "earlier";
const TAG: Record<Phase, string> = { live: "In effect", upcoming: "Coming up", earlier: "Earlier" };

function Item({ n, phase, index }: { n: Notice; phase: Phase; index: number }) {
  return (
    // Not the scroll fade: it only restarts on a new page, so after a search it could leave a card hidden.
    <li className="card card-hover rise space-y-2 text-sm" style={{ "--index": Math.min(index, 6) } as React.CSSProperties}>
      <span className={`tag ${phase === "live" ? (n.severity === "high" ? "tag-red" : "tag-yellow") : phase === "upcoming" ? "tag-blue" : "tag-plain"}`}>{TAG[phase]}</span>
      <h3 className="card-title"><Link href={`/notices/${n.id}`} className="card-link">{noticeTitle(n)}</Link></h3>
      <p className="line-clamp-2">{n.text}</p>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="meta">{n.source} · {phase === "upcoming" && n.starts ? `starts ${dateTime(n.starts)}` : `issued ${dateTime(n.issued)}`}{n.resolved ? ` · resolved ${dateTime(n.resolved)}` : ""}{n.edited ? ` · updated ${dateTime(n.edited)}` : ""}</p>
        <NoticeEditLink id={n.id} />
      </div>
    </li>
  );
}

function Group({ title, notices, phase, none }: { title: string; notices: Notice[]; phase: Phase; none?: string }) {
  return (
    <section className="min-w-0 space-y-4">
      <h2 className="section-title">{title}</h2>
      {notices.length ? <ul className="space-y-3">{notices.map((n, i) => <Item key={n.id} n={n} phase={phase} index={i} />)}</ul> : <p className="empty">{none}</p>}
    </section>
  );
}

export default async function Notices({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = readSearch((await searchParams).q);
  const [{ active, upcoming = [], recent, kinds, earlier_total }, town] = await Promise.all([
    serverApi<{ active: Notice[]; upcoming?: Notice[]; recent: Notice[]; kinds?: string[]; earlier_total?: number }>(`/notices${q ? `?${new URLSearchParams({ q })}` : ""}`),
    // Only the admin form uses this; the page still shows if it can't be loaded.
    serverApi<{ neighbourhoods?: { id: string; name: string; streets?: string[] }[] }>("/town").catch(() => null),
  ]);
  const found = active.length + upcoming.length + recent.length;
  return (
    <div className="space-y-12">
      <PageHeader eyebrow="From the town" title="Town notices" />
      <NewNotice kinds={kinds ?? [...new Set([...active, ...upcoming, ...recent].map((n) => n.kind))].sort()} areas={town?.neighbourhoods ?? []} />
      <div className="space-y-2">
        <ListSearch action="/notices" label="Search notices, old ones too" placeholder="Try water, road or Mill Street" q={q} clearHref="/notices" />
        {q && <p className="meta" role="status">{found} {found === 1 ? "notice" : "notices"} found</p>}
      </div>
      {q && !found && (
        <p className="empty">
          We couldn&apos;t find a notice about &ldquo;<span className="break-words">{q}</span>&rdquo;. Try a street name or a shorter word. <Link href="/notices" className="link">See the latest notices</Link>
        </p>
      )}
      {(!q || found > 0) && (
        <NoticeMap notices={[...active.map((n) => ({ ...n, phase: "live" as const })), ...upcoming.map((n) => ({ ...n, phase: "upcoming" as const })),
          ...recent.map((n) => ({ ...n, phase: "earlier" as const }))]} />
      )}
      {q ? (
        // A search shows only the groups that have something in them.
        <>
          {active.length > 0 && <Group title="In effect now" notices={active} phase="live" />}
          {upcoming.length > 0 && <Group title="Coming up" notices={upcoming} phase="upcoming" />}
          {recent.length > 0 && <Group title="Earlier" notices={recent} phase="earlier" />}
        </>
      ) : (
        <>
          <Group title="In effect now" notices={active} phase="live" none="No active notices." />
          <div className="grid items-start gap-12 md:grid-cols-2 md:gap-6">
            <Group title="Coming up" notices={upcoming} phase="upcoming" none="No planned closures or works yet. Scheduled notices show here before they start." />
            <div className="min-w-0 space-y-3">
              <Group title="Recent" notices={recent} phase="earlier" none="No earlier notices." />
              {!!earlier_total && earlier_total > recent.length && (
                <p className="text-sm text-muted">These are the latest {recent.length} of {earlier_total} earlier notices. Search to find an older one.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

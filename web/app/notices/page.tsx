import type { Metadata } from "next";
import Link from "next/link";

import { NewNotice, NoticeEditLink } from "@/components/NoticeEditor";
import { NoticeMap } from "@/components/NoticeMap";
import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { noticeTitle } from "@/lib/notices";
import type { Notice } from "@/lib/types";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Notices", description: "Official notices from the Town of Fergie: closures, outages, water and parking.", path: "/notices" });

type Phase = "live" | "upcoming" | "earlier";
const TAG: Record<Phase, string> = { live: "In effect", upcoming: "Coming up", earlier: "Earlier" };

function Item({ n, phase }: { n: Notice; phase: Phase }) {
  return (
    <li data-reveal className="card card-hover space-y-2 text-sm">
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

export default async function Notices() {
  const [{ active, upcoming = [], recent, kinds }, town] = await Promise.all([
    serverApi<{ active: Notice[]; upcoming?: Notice[]; recent: Notice[]; kinds?: string[] }>("/notices"),
    // Only the admin form uses this; the page still shows if it can't be loaded.
    serverApi<{ neighbourhoods?: { id: string; name: string; streets?: string[] }[] }>("/town").catch(() => null),
  ]);
  return (
    <div className="mx-auto max-w-3xl space-y-12">
      <PageHeader eyebrow="From the town" title="Town notices" />
      <NewNotice kinds={kinds ?? [...new Set([...active, ...upcoming, ...recent].map((n) => n.kind))].sort()} areas={town?.neighbourhoods ?? []} />
      <NoticeMap notices={[...active.map((n) => ({ ...n, phase: "live" as const })), ...upcoming.map((n) => ({ ...n, phase: "upcoming" as const })),
        ...recent.map((n) => ({ ...n, phase: "earlier" as const }))]} />
      <section className="space-y-4"><h2 className="section-title">In effect now</h2>
        {active.length ? <ul className="space-y-3">{active.map((n) => <Item key={n.id} n={n} phase="live" />)}</ul> : <p className="empty">No active notices.</p>}
      </section>
      <div className="grid items-start gap-12 md:grid-cols-2 md:gap-6">
        <section className="min-w-0 space-y-4"><h2 className="section-title">Coming up</h2>
          {upcoming.length ? <ul className="space-y-3">{upcoming.map((n) => <Item key={n.id} n={n} phase="upcoming" />)}</ul>
            : <p className="empty">No planned closures or works yet. Scheduled notices show here before they start.</p>}
        </section>
        <section className="min-w-0 space-y-4"><h2 className="section-title">Recent</h2>
          {recent.length ? <ul className="space-y-3">{recent.map((n) => <Item key={n.id} n={n} phase="earlier" />)}</ul> : <p className="empty">No earlier notices.</p>}
        </section>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { noticeTitle } from "@/lib/notices";
import type { Notice } from "@/lib/types";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Notices", description: "Official notices from the Town of Fergie: closures, outages, water and parking.", path: "/notices" });

function Item({ n, live }: { n: Notice; live?: boolean }) {
  return (
    <li data-reveal className="card card-hover space-y-2 text-sm">
      <span className={`tag ${live ? (n.severity === "high" ? "tag-red" : "tag-yellow") : "tag-plain"}`}>{live ? "In effect" : "Earlier"}</span>
      <h3 className="card-title"><Link href={`/notices/${n.id}`} className="card-link">{noticeTitle(n)}</Link></h3>
      <p className="line-clamp-2">{n.text}</p>
      <p className="meta">{n.source} · issued {dateTime(n.issued)}{n.resolved ? ` · resolved ${dateTime(n.resolved)}` : ""}</p>
    </li>
  );
}

export default async function Notices() {
  const { active, recent } = await serverApi<{ active: Notice[]; recent: Notice[] }>("/notices");
  return (
    <div className="mx-auto max-w-3xl space-y-12">
      <PageHeader eyebrow="From the town" title="Town notices" />
      <section className="space-y-4"><h2 className="section-title">In effect now</h2>
        {active.length ? <ul className="space-y-3">{active.map((n) => <Item key={n.id} n={n} live />)}</ul> : <p className="empty">No active notices.</p>}
      </section>
      <section className="space-y-4"><h2 className="section-title">Recent</h2><ul className="space-y-3">{recent.map((n) => <Item key={n.id} n={n} />)}</ul></section>
    </div>
  );
}

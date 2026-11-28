import type { Metadata } from "next";

import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Notices", description: "Official notices from the Town of Fergie: closures, outages, water and parking.", path: "/notices" });

export type Notice = { id: string; kind: string; severity: string; issued: string; expires?: string | null; resolved?: string | null;
  street?: string; neighbourhood?: string; text: string; source: string };

function Item({ n, live }: { n: Notice; live?: boolean }) {
  return (
    <li data-reveal className="card space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`tag ${live ? (n.severity === "high" ? "tag-red" : "tag-yellow") : "tag-plain"}`}>{n.kind.replace(/_/g, " ")}</span>
        {n.street && <span className="font-medium text-ink">{n.street}</span>}
      </div>
      <p>{n.text}</p>
      <p className="meta">{n.source} · issued {n.issued.replace("T", " ")}{n.resolved ? ` · resolved ${n.resolved.replace("T", " ")}` : ""}</p>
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

import type { Metadata } from "next";
import Link from "next/link";

import { dateTime } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { KindIcon, KindTag } from "@/components/KindTag";
import { serverApi } from "@/lib/api";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Community board", description: "Lost and found, road closures, help offered and wanted in Fergie.", path: "/board" });

export type Post = { id: string; kind: string; title: string; body: string; neighbourhood?: string; created: string;
  author: string; reply_count: number; reaction_counts: Record<string, number> };
const KINDS: [string, string][] = [["lost_found", "Lost & found"], ["road_closure", "Road closures"], ["looking_for", "Looking for"],
  ["help_offered", "Help offered"], ["event", "Events"], ["general", "General"]];

export default async function Board({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  const res = await serverApi<{ total: number; items: Post[] }>(`/board?limit=50${kind ? `&kind=${encodeURIComponent(kind)}` : ""}`);
  const kindName = new Map(KINDS);
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader eyebrow="Neighbour to neighbour" title="Community board"
        action={<div className="flex flex-wrap gap-2"><Link href="/board/mine" className="btn btn-secondary">My posts</Link><Link href="/board/new" className="btn btn-primary">Post to the town</Link></div>} />
      <nav className="flex flex-wrap gap-2" aria-label="Filter posts">
        <Link href="/board" aria-current={!kind ? "true" : undefined} className={`chip ${!kind ? "chip-on" : ""}`}>All</Link>
        {KINDS.map(([k, label]) => (
          <Link key={k} href={`/board?kind=${k}`} aria-current={kind === k ? "true" : undefined} className={`chip kind-filter kind-${k} ${kind === k ? "chip-on" : ""}`}><KindIcon kind={k} />{label}</Link>
        ))}
      </nav>
      <ul className="space-y-3">
        {res.items.map((p, i) => (
          <li key={p.id} className={`card card-hover kind-card kind-${p.kind} rise space-y-2`} style={{ "--index": Math.min(i, 6) } as React.CSSProperties}>
            <KindTag kind={p.kind} label={kindName.get(p.kind)} />
            <h2 className="card-title"><Link href={`/board/${p.id}`} className="card-link">{p.title}</Link></h2>
            <p className="line-clamp-2 text-sm">{p.body}</p>
            <p className="meta">{p.author} · {dateTime(p.created.slice(0, 10))} · {p.reply_count} {p.reply_count === 1 ? "reply" : "replies"}</p>
          </li>
        ))}
      </ul>
      {res.total === 0 && <p className="empty">No posts here yet.</p>}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { dateTime } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { KindIcon, KindTag } from "@/components/KindTag";
import { NotTownAlert } from "@/components/NotTownAlert";
import { Pagination } from "@/components/Pagination";
import { serverApi } from "@/lib/api";
import { laterBoardDay } from "@/lib/board";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Community board", description: "Lost and found, road closures, help offered and wanted in Fergie.", path: "/board" });

export type Post = { id: string; kind: string; title: string; body: string; neighbourhood?: string; created: string;
  author: string; reply_count: number; reaction_counts: Record<string, number>; published?: string | null; from_admin?: boolean };
const KINDS: [string, string][] = [["lost_found", "Lost & found"], ["road_closure", "Road closures"], ["looking_for", "Looking for"],
  ["help_offered", "Help offered"], ["event", "Events"], ["general", "General"]];

const PER_PAGE = 20;

export default async function Board({ searchParams }: { searchParams: Promise<{ kind?: string; page?: string }> }) {
  const sp = await searchParams;
  const { kind } = sp;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const qs = new URLSearchParams({ limit: String(PER_PAGE), offset: String((page - 1) * PER_PAGE), ...(kind ? { kind } : {}) });
  const res = await serverApi<{ total: number; items: Post[] }>(`/board?${qs}`);
  const lastPage = Math.max(1, Math.ceil(res.total / PER_PAGE));
  // The type stays chosen from page to page. Page 1 has no number in its address.
  const pageLink = (n: number) => {
    const q = new URLSearchParams({ ...(kind ? { kind } : {}), ...(n > 1 ? { page: String(n) } : {}) }).toString();
    return q ? `/board?${q}` : "/board";
  };
  if (page > lastPage) redirect(pageLink(lastPage));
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
      {res.total > 0 && (
        <p className="meta" role="status">
          {res.total} {res.total === 1 ? "post" : "posts"}{lastPage > 1 && ` · showing ${(page - 1) * PER_PAGE + 1} to ${(page - 1) * PER_PAGE + res.items.length}`} · newest on the board first
        </p>
      )}
      <ul className="space-y-3">
        {res.items.map((p, i) => (
          <li key={p.id} className={`card card-hover kind-card kind-${p.kind} rise space-y-2`} style={{ "--index": Math.min(i, 6) } as React.CSSProperties}>
            <KindTag kind={p.kind} label={kindName.get(p.kind)} />
            <h2 className="card-title"><Link href={`/board/${p.id}`} className="card-link">{p.title}</Link></h2>
            <p className="line-clamp-2 text-sm">{p.body}</p>
            {p.kind === "road_closure" && !p.from_admin && <NotTownAlert />}
            <p className="meta">{p.author} · {dateTime(p.created.slice(0, 10))}{laterBoardDay(p) && ` · on the board since ${dateTime(laterBoardDay(p)!)}`} · {p.reply_count} {p.reply_count === 1 ? "reply" : "replies"}</p>
          </li>
        ))}
      </ul>
      {res.total === 0 && <p className="empty">No posts here yet.</p>}
      <Pagination label="Pages of posts" page={page} last={lastPage} href={pageLink} />
    </div>
  );
}

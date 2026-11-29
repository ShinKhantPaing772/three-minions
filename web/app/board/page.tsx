import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { dateTime } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { KindIcon, KindTag } from "@/components/KindTag";
import { ListSearch } from "@/components/ListSearch";
import { NotTownAlert } from "@/components/NotTownAlert";
import { Pagination } from "@/components/Pagination";
import { serverApi } from "@/lib/api";
import { laterBoardDay } from "@/lib/board";
import { readSearch } from "@/lib/search";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Community board", description: "Lost and found, road closures, help offered and wanted in Fergie.", path: "/board" });

export type Post = { id: string; kind: string; title: string; body: string; neighbourhood?: string; created: string;
  author: string; reply_count: number; reaction_counts: Record<string, number>; published?: string | null; from_admin?: boolean };
const KINDS: [string, string][] = [["lost_found", "Lost & found"], ["road_closure", "Road closures"], ["looking_for", "Looking for"],
  ["help_offered", "Help offered"], ["event", "Events"], ["general", "General"]];

const PER_PAGE = 20;

export default async function Board({ searchParams }: { searchParams: Promise<{ kind?: string; page?: string; q?: string }> }) {
  const sp = await searchParams;
  const { kind } = sp;
  const q = readSearch(sp.q);
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const qs = new URLSearchParams({ limit: String(PER_PAGE), offset: String((page - 1) * PER_PAGE), ...(kind ? { kind } : {}), ...(q ? { q } : {}) });
  const res = await serverApi<{ total: number; items: Post[] }>(`/board?${qs}`);
  const lastPage = Math.max(1, Math.ceil(res.total / PER_PAGE));
  // The type and the search stay from page to page. Page 1 has no number in its address.
  const link = (k?: string, words = q, n = 1) => {
    const query = new URLSearchParams({ ...(k ? { kind: k } : {}), ...(words ? { q: words } : {}), ...(n > 1 ? { page: String(n) } : {}) }).toString();
    return query ? `/board?${query}` : "/board";
  };
  const pageLink = (n: number) => link(kind, q, n);
  if (page > lastPage) redirect(pageLink(lastPage));
  const kindName = new Map(KINDS);
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Neighbour to neighbour" title="Community board"
        action={<div className="flex flex-wrap gap-2"><Link href="/board/mine" className="btn btn-secondary">My posts</Link><Link href="/board/new" className="btn btn-primary">Post to the town</Link></div>} />
      <ListSearch action="/board" label="Search the board" placeholder="Try lost cat, snow or dog" q={q} keep={{ kind }} clearHref={link(kind, "")} />
      <nav className="flex flex-wrap gap-2" aria-label="Filter posts">
        <Link href={link()} aria-current={!kind ? "true" : undefined} className={`chip ${!kind ? "chip-on" : ""}`}>All</Link>
        {KINDS.map(([k, label]) => (
          <Link key={k} href={link(k)} aria-current={kind === k ? "true" : undefined} className={`chip kind-filter kind-${k} ${kind === k ? "chip-on" : ""}`}><KindIcon kind={k} />{label}</Link>
        ))}
      </nav>
      {res.total > 0 && (
        <p className="meta" role="status">
          {res.total} {res.total === 1 ? "post" : "posts"}{q && " found"}{lastPage > 1 && ` · showing ${(page - 1) * PER_PAGE + 1} to ${(page - 1) * PER_PAGE + res.items.length}`} · newest on the board first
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
      {res.total === 0 && (q ? (
        <p className="empty">
          We couldn&apos;t find any posts about &ldquo;<span className="break-words">{q}</span>&rdquo;{kind ? " of this type" : ""}. Try a shorter word{kind && <>, or <Link href={link()} className="link">look at every type</Link></>}.
          Search looks at what posts say, not at who wrote them.
        </p>
      ) : <p className="empty">No posts here yet.</p>)}
      <Pagination label="Pages of posts" page={page} last={lastPage} href={pageLink} />
    </div>
  );
}

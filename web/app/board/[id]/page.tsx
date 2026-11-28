import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { PostActions, ReportReply } from "@/components/PostActions";
import { serverApi, serverApiIfFound } from "@/lib/api";
import { kindName } from "@/lib/board";
import { dateTime } from "@/lib/format";
import { clip, pageMeta } from "@/lib/site";

type Reply = { id: string; author: string; text: string; created: string; parent_reply_id?: string | null };
type Full = { id: string; kind: string; status: string; title: string; body: string; author: string; created: string; neighbourhood?: string;
  reaction_counts: Record<string, number>; replies: Reply[] };

const load = (id: string) => serverApiIfFound<Full>(`/board/${id}`);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const p = await load((await params).id);
  if (!p) return { title: "Post not found" };
  const path = `/board/${p.id}`;
  return pageMeta({ title: p.title, description: clip(p.body), path, type: "article", image: `${path}/opengraph-image` });
}

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p) notFound();
  // Extra reading only: the post still shows if this list can't be loaded.
  const alike = await serverApi<{ items: { id: string; title: string }[] }>(`/board?kind=${encodeURIComponent(p.kind)}&limit=4`).catch(() => null);
  const more = alike?.items.filter((x) => x.id !== p.id).slice(0, 3) ?? [];
  return (
    <article className="mx-auto max-w-2xl space-y-8">
      <BackLink href="/board">Community board</BackLink>
      <header className="space-y-3 border-b border-line pb-6">
        <Link href={`/board?kind=${p.kind}`} className="tag tag-plain">{kindName(p.kind)}</Link>
        <h1 className="page-title">{p.title}</h1>
        <p className="meta capitalize">{p.author} · {dateTime(p.created)}{p.neighbourhood ? ` · ${p.neighbourhood.replace("-", " ")}` : ""}</p>
      </header>
      <p className="lede whitespace-pre-line">{p.body}</p>
      <PostActions id={p.id} title={p.title} counts={p.reaction_counts} />
      <section className="space-y-2 border-t border-line pt-8">
        <h2 className="section-title">{p.replies.length} {p.replies.length === 1 ? "reply" : "replies"}</h2>
        <div className="divide-y divide-line">
          {p.replies.map((r) => (
            <div key={r.id} className={`py-4 text-sm ${r.parent_reply_id ? "ml-3 border-l border-edge pl-4 sm:ml-8" : ""}`}>
              <p>{r.text}</p>
              <p className="meta mt-1">{r.author} · {dateTime(r.created)} · <ReportReply replyId={r.id} /></p>
            </div>
          ))}
        </div>
        {!p.replies.length && <p className="text-sm text-muted">No replies yet.</p>}
      </section>
      {more.length > 0 && (
        <nav aria-label="Similar posts" className="space-y-3 border-t border-line pt-8">
          <h2 className="section-title">More like this</h2>
          <ul className="divide-y divide-line">{more.map((x) => <li key={x.id} className="py-3"><Link href={`/board/${x.id}`} className="link text-sm">{x.title}</Link></li>)}</ul>
        </nav>
      )}
    </article>
  );
}

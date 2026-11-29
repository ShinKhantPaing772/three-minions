import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { KindTag } from "@/components/KindTag";
import { NotTownAlert } from "@/components/NotTownAlert";
import { PostActions } from "@/components/PostActions";
import { ReplyThread, type BoardReply } from "@/components/ReplyThread";
import { serverApi, serverApiIfFound } from "@/lib/api";
import { laterBoardDay } from "@/lib/board";
import { dateTime } from "@/lib/format";
import { clip, pageMeta } from "@/lib/site";

type Full = { id: string; kind: string; status: string; title: string; body: string; author: string; created: string; neighbourhood?: string;
  reaction_counts: Record<string, number>; replies: BoardReply[];
  published?: string | null; from_admin?: boolean };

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
  const count = p.replies.filter((r) => !r.deleted).length;
  // Extra reading only: the post still shows if this list can't be loaded.
  const alike = await serverApi<{ items: { id: string; title: string }[] }>(`/board?kind=${encodeURIComponent(p.kind)}&limit=4`).catch(() => null);
  const more = alike?.items.filter((x) => x.id !== p.id).slice(0, 3) ?? [];
  return (
    <article className="mx-auto max-w-2xl space-y-8">
      <BackLink href="/board">Community board</BackLink>
      <header className="space-y-3 border-b border-line pb-6">
        <Link href={`/board?kind=${p.kind}`} className="tap inline-block"><KindTag kind={p.kind} /></Link>
        <h1 className="page-title">{p.title}</h1>
        <p className="meta">{p.author} · {dateTime(p.created)}{p.neighbourhood && <> · <span className="capitalize">{p.neighbourhood.replace("-", " ")}</span></>}{laterBoardDay(p) && ` · on the board since ${dateTime(laterBoardDay(p)!)}`}</p>
        {p.kind === "road_closure" && !p.from_admin && <NotTownAlert />}
      </header>
      <p className="lede whitespace-pre-line">{p.body}</p>
      <PostActions id={p.id} title={p.title} counts={p.reaction_counts} />
      <section className="space-y-2 border-t border-line pt-8">
        <h2 className="section-title">{count} {count === 1 ? "reply" : "replies"}</h2>
        <ReplyThread postId={p.id} replies={p.replies} />
      </section>
      {more.length > 0 && (
        <nav aria-label="Similar posts" className="space-y-3 border-t border-line pt-8">
          <h2 className="section-title">More like this</h2>
          <ul className="divide-y divide-line">{more.map((x) => <li key={x.id}><Link href={`/board/${x.id}`} className="link block py-3 text-sm">{x.title}</Link></li>)}</ul>
        </nav>
      )}
    </article>
  );
}

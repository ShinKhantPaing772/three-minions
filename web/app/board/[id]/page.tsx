import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostActions } from "@/components/PostActions";
import { ReplyThread, type BoardReply } from "@/components/ReplyThread";
import { serverApiIfFound } from "@/lib/api";
import { clip, pageMeta } from "@/lib/site";

type Full = { id: string; title: string; body: string; author: string; created: string; neighbourhood?: string;
  reaction_counts: Record<string, number>; replies: BoardReply[] };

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
  return (
    <article className="mx-auto max-w-2xl space-y-8">
      <header className="rise space-y-3 border-b border-line pb-6">
        <p className="eyebrow">Community board</p>
        <h1 className="page-title">{p.title}</h1>
        <p className="meta capitalize">{p.author} · {p.created.replace("T", " ")}{p.neighbourhood ? ` · ${p.neighbourhood.replace("-", " ")}` : ""}</p>
      </header>
      <p className="lede whitespace-pre-line">{p.body}</p>
      <PostActions id={p.id} title={p.title} counts={p.reaction_counts} />
      <section className="space-y-2 border-t border-line pt-8">
        <h2 className="section-title">{count} {count === 1 ? "reply" : "replies"}</h2>
        <ReplyThread postId={p.id} replies={p.replies} />
      </section>
    </article>
  );
}

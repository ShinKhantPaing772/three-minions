import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostActions, ReportReply } from "@/components/PostActions";
import { serverApiIfFound } from "@/lib/api";

type Reply = { id: string; author: string; text: string; created: string; parent_reply_id?: string | null };
type Full = { id: string; title: string; body: string; author: string; created: string; neighbourhood?: string;
  reaction_counts: Record<string, number>; replies: Reply[] };

const load = (id: string) => serverApiIfFound<Full>(`/board/${id}`);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const p = await load((await params).id);
  if (!p) return { title: "Post not found" };
  const description = p.body.slice(0, 160);
  return { title: p.title, description,
    openGraph: { title: p.title, description, type: "article", siteName: "Fergie community board" },
    twitter: { card: "summary", title: p.title, description } };
}

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p) notFound();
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
        <h2 className="section-title">{p.replies.length} {p.replies.length === 1 ? "reply" : "replies"}</h2>
        <div className="divide-y divide-line">
          {p.replies.map((r) => (
            <div key={r.id} className={`py-4 text-sm ${r.parent_reply_id ? "ml-3 border-l border-edge pl-4 sm:ml-8" : ""}`}>
              <p>{r.text}</p>
              <p className="meta mt-1">{r.author} · {r.created?.replace("T", " ")} · <ReportReply replyId={r.id} /></p>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}

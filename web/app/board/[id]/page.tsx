import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostActions, ReportReply } from "@/components/PostActions";
import { serverApi } from "@/lib/api";

type Reply = { id: string; author: string; text: string; created: string; parent_reply_id?: string | null };
type Full = { id: string; title: string; body: string; author: string; created: string; neighbourhood?: string;
  reaction_counts: Record<string, number>; replies: Reply[] };

async function load(id: string) {
  try { return await serverApi<Full>(`/board/${id}`); } catch { return null; }
}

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
    <article className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">{p.title}</h1>
      <p className="text-xs opacity-60">{p.author} · {p.created.replace("T", " ")}{p.neighbourhood ? ` · ${p.neighbourhood.replace("-", " ")}` : ""}</p>
      <p className="whitespace-pre-line">{p.body}</p>
      <PostActions id={p.id} title={p.title} counts={p.reaction_counts} />
      <section className="space-y-3">
        <h2 className="font-semibold">{p.replies.length} replies</h2>
        {p.replies.map((r) => (
          <div key={r.id} className={`text-sm border-l-2 pl-3 ${r.parent_reply_id ? "ml-6" : ""}`}>
            <p>{r.text}</p>
            <p className="text-xs opacity-60">{r.author} · {r.created?.replace("T", " ")} · <ReportReply replyId={r.id} /></p>
          </div>
        ))}
      </section>
    </article>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import { kindName } from "@/lib/board";
import { dateTime } from "@/lib/format";

type Mine = { id: string; kind: string; title: string; body: string; created: string; status: string; rejection_reason?: string | null };
const STATUS: Record<string, [string, string]> = {
  approved: ["On the board", "tag-green"], pending: ["Waiting for review", "tag-yellow"], rejected: ["Not published", "tag-red"],
};

export default function MyPosts() {
  const { session, ready } = useSession();
  const [posts, setPosts] = useState<Mine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const token = session?.token;
  const load = useCallback(() => {
    setError(null);
    api<Mine[]>("/board/mine").then(setPosts).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load your posts"));
  }, []);
  useEffect(() => { setPosts(null); if (token) load(); }, [token, load]);

  if (!ready) return null;
  if (!session) return <p className="empty mx-auto max-w-md text-center"><Link href="/login" className="link">Sign in</Link> to see your posts.</p>;
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader eyebrow="Community board" title="My posts" action={<div className="flex flex-wrap gap-2"><Link href="/requests" className="btn btn-secondary">My requests</Link><Link href="/board/new" className="btn btn-primary">Post to the town</Link></div>}>
        <p className="text-sm">Only you can see this list.</p>
      </PageHeader>
      {error ? <p role="alert" className="empty">{error} <button className="link" onClick={load}>Try again</button></p>
        : !posts ? <p className="meta" role="status">Loading your posts…</p>
        : !posts.length ? <p className="empty">You haven&apos;t posted yet.</p>
        : (
          <ul className="space-y-3">
            {posts.map((p) => {
              const [label, colour] = STATUS[p.status] ?? [p.status, "tag-plain"];
              return (
                <li key={p.id} className="card space-y-2">
                  <div className="flex flex-wrap gap-2"><span className={`tag ${colour}`}>{label}</span><span className="tag tag-plain">{kindName(p.kind)}</span></div>
                  <h2 className="card-title">{p.status === "approved" ? <Link href={`/board/${p.id}`} className="link">{p.title}</Link> : p.title}</h2>
                  <p className="whitespace-pre-line text-sm">{p.body}</p>
                  {p.status === "rejected" && p.rejection_reason && <p className="text-sm text-red-ink">Reason: {p.rejection_reason}</p>}
                  <p className="meta">{dateTime(p.created)}</p>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}

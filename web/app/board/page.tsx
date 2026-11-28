import type { Metadata } from "next";
import Link from "next/link";

import { serverApi } from "@/lib/api";

export const metadata: Metadata = { title: "Community board", description: "Lost and found, road closures, help offered and wanted in Fergie." };

export type Post = { id: string; kind: string; title: string; body: string; neighbourhood?: string; created: string;
  author: string; reply_count: number; reaction_counts: Record<string, number> };
const KINDS: [string, string][] = [["lost_found", "Lost & found"], ["road_closure", "Road closures"], ["looking_for", "Looking for"],
  ["help_offered", "Help offered"], ["event", "Events"], ["general", "General"]];

export default async function Board({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  const res = await serverApi<{ total: number; items: Post[] }>(`/board?limit=50${kind ? `&kind=${encodeURIComponent(kind)}` : ""}`);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Community board</h1>
        <Link href="/board/new" className="rounded-md bg-foreground text-background px-4 py-2 text-sm">Post to the town</Link>
      </div>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filter posts">
        <Link href="/board" className={`rounded-full border px-3 py-1 ${!kind ? "bg-foreground text-background" : ""}`}>All</Link>
        {KINDS.map(([k, label]) => (
          <Link key={k} href={`/board?kind=${k}`} className={`rounded-full border px-3 py-1 ${kind === k ? "bg-foreground text-background" : ""}`}>{label}</Link>
        ))}
      </nav>
      <ul className="space-y-3">
        {res.items.map((p) => (
          <li key={p.id} className="rounded-lg border border-black/10 dark:border-white/15 p-4">
            <Link href={`/board/${p.id}`} className="font-medium hover:underline">{p.title}</Link>
            <p className="text-sm mt-1 line-clamp-2">{p.body}</p>
            <p className="text-xs opacity-60 mt-2">{p.author} · {p.created.slice(0, 10)} · {p.reply_count} replies</p>
          </li>
        ))}
      </ul>
      {res.total === 0 && <p className="text-sm opacity-70">No posts here yet.</p>}
    </div>
  );
}

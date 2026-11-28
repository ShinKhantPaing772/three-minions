"use client";

import Link from "next/link";
import { useState } from "react";

import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";

const KINDS: [string, string][] = [["general", "General"], ["lost_found", "Lost & found"], ["road_closure", "Road closure"],
  ["looking_for", "Looking for"], ["help_offered", "Help offered"], ["event", "Event"]];
const field = "w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm";

export default function NewPost() {
  const { session, ready } = useSession();
  const [f, setF] = useState({ kind: "general", title: "", body: "" });
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!ready) return null;
  if (!session) return <p><Link href="/login" className="underline">Sign in</Link> to post to the town.</p>;
  if (done) return (
    <div className="space-y-2"><p role="status">{done}</p><Link href="/board" className="underline">Back to the board</Link></div>
  );
  return (
    <form className="max-w-xl space-y-3" onSubmit={async (e) => {
      e.preventDefault(); setError(null);
      try { setDone((await api<{ message: string }>("/board", { method: "POST", body: JSON.stringify(f) })).message); }
      catch (err) { setError(err instanceof Error ? err.message : "Couldn't post"); }
    }}>
      <h1 className="text-2xl font-semibold">Post to the town</h1>
      <p className="text-sm opacity-70">Every post is checked by an admin before it appears. Don&apos;t include anyone&apos;s address or phone number but your own.</p>
      <label htmlFor="kind" className="block text-sm">Type</label>
      <select id="kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={field}>
        {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <label htmlFor="title" className="block text-sm">Title</label>
      <input id="title" required minLength={3} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={field} />
      <label htmlFor="body" className="block text-sm">Message</label>
      <textarea id="body" required minLength={3} maxLength={3000} rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} className={field} />
      <button className="rounded-md bg-foreground text-background px-4 py-2 text-sm">Send for review</button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  );
}

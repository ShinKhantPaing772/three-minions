"use client";

import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";

const KINDS: [string, string][] = [["general", "General"], ["lost_found", "Lost & found"], ["road_closure", "Road closure"],
  ["looking_for", "Looking for"], ["help_offered", "Help offered"], ["event", "Event"]];

export default function NewPost() {
  const { session, ready } = useSession();
  const [f, setF] = useState({ kind: "general", title: "", body: "" });
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!ready) return null;
  if (!session) return <p className="empty mx-auto max-w-md text-center"><Link href="/login" className="link">Sign in</Link> to post to the town.</p>;
  if (done) return (
    <div className="empty mx-auto max-w-md space-y-4 text-center"><p role="status">{done}</p><div className="flex flex-wrap justify-center gap-2"><Link href="/board/mine" className="btn btn-primary">See my posts</Link><Link href="/board" className="btn btn-secondary">Back to the board</Link></div></div>
  );
  return (
    <div className="mx-auto max-w-xl space-y-8">
      <PageHeader eyebrow="Community board" title="Post to the town">
        <p className="text-sm">Every post is checked by an admin before it appears. Don&apos;t include anyone&apos;s address or phone number but your own.</p>
      </PageHeader>
    <form className="card space-y-4 sm:p-8" onSubmit={async (e) => {
      e.preventDefault(); setError(null); setBusy(true);
      try { setDone((await api<{ message: string }>("/board", { method: "POST", body: JSON.stringify(f) })).message); }
      catch (err) { setError(err instanceof Error ? err.message : "Couldn't send your post. Try again."); }
      finally { setBusy(false); }
    }}>
      <div>
        <label htmlFor="kind" className="label">Type</label>
        <select id="kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className="field">
          {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="title" className="label">Title</label>
        <input id="title" required minLength={3} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className="field" />
      </div>
      <div>
        <label htmlFor="body" className="label">Message</label>
        <textarea id="body" required minLength={3} maxLength={3000} rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} className="field" />
      </div>
      <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send for review"}</button>
      {error && <p role="alert" className="text-sm text-red-ink">{error}</p>}
    </form>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";

import { useSession } from "./useSession";

type Mine = { shoutout: { id: string; text: string; status: string; reason?: string | null } | null; can_write: boolean; why_not?: string | null };
const MAX = 280;
const STATUS: Record<string, string> = { pending: "Waiting for review", approved: "Showing on this page", rejected: "Not published" };

/** Write a shoutout, or see the one you wrote. Reading shoutouts never needs an account; writing one does. */
export function ShoutoutForm({ businessId, name }: { businessId: string; name: string }) {
  const { session, ready } = useSession();
  const [mine, setMine] = useState<Mine | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = session?.token;

  useEffect(() => {
    setMine(null);
    if (token) api<Mine>(`/businesses/${businessId}/shoutouts/mine`).then(setMine).catch(() => {});
  }, [token, businessId]);

  if (!ready) return null;
  if (!session) return (
    <p className="text-sm"><Link href={`/login?next=/businesses/${businessId}`} className="link">Sign in</Link> to write a shoutout for {name}.</p>
  );
  if (!mine) return null;
  if (mine.shoutout) return (
    <div className="space-y-1 rounded-md bg-bone px-3 py-2 text-sm">
      <p><span className={`tag mr-2 ${mine.shoutout.status === "approved" ? "tag-green" : mine.shoutout.status === "rejected" ? "tag-red" : "tag-yellow"}`}>{STATUS[mine.shoutout.status] ?? mine.shoutout.status}</span>Your shoutout</p>
      <p className="text-ink">&ldquo;{mine.shoutout.text}&rdquo;</p>
      {mine.shoutout.reason && <p><span className="font-medium text-ink">Admin&apos;s reason: </span>{mine.shoutout.reason}</p>}
    </div>
  );
  if (!mine.can_write) return mine.why_not ? <p className="meta">{mine.why_not}</p> : null;
  if (!open) return <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>Write a shoutout</button>;

  return (
    <form className="space-y-2" onSubmit={async (e) => {
      e.preventDefault(); setError(null); setBusy(true);
      try {
        await api(`/businesses/${businessId}/shoutouts`, { method: "POST", body: JSON.stringify({ text }) });
        setMine({ shoutout: { id: "", text: text.trim(), status: "pending" }, can_write: false });
      } catch (err) { setError(err instanceof Error ? err.message : "Couldn't send it. Try again."); }
      finally { setBusy(false); }
    }}>
      <label htmlFor="shoutout-text" className="label">What do you like about {name}?</label>
      <textarea id="shoutout-text" required minLength={3} maxLength={MAX} rows={3} className="field" value={text}
        onChange={(e) => setText(e.target.value)} aria-describedby="shoutout-hint" />
      <p id="shoutout-hint" className="meta">{MAX - text.length} characters left. Shown with your display name once an admin checks it. Please don&apos;t name staff or other people.</p>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send for review"}</button>
        <button type="button" className="btn btn-secondary" onClick={() => { setOpen(false); setError(null); }}>Cancel</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-ink">{error}</p>}
    </form>
  );
}

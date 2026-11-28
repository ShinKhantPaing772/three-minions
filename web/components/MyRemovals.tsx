"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";

type Appeal = { state: "waiting" | "restored" | "declined"; details?: string | null; reason?: string | null; submitted?: string | null; decided?: string | null };
type Removal = { id: string; where: { title: string; href: string; event: boolean }; words: string | null; written?: string | null;
  reason: string; decided?: string | null; can_appeal: boolean; appeal: Appeal | null };

const STATE: Record<Appeal["state"], [string, string]> = {
  waiting: ["Appeal waiting", "tag-yellow"], restored: ["Restored", "tag-green"], declined: ["Stays removed", "tag-red"],
};

function One({ r, onSent }: { r: Removal; onSent: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [label, colour] = r.appeal ? STATE[r.appeal.state] : ["Removed", "tag-red"];
  const what = r.where.event ? "comment" : "reply";

  return (
    <li className="card space-y-2">
      <div className="flex flex-wrap gap-2"><span className={`tag ${colour}`}>{label}</span><span className="tag tag-plain">Your {what}</span></div>
      <h3 className="card-title">On <Link href={r.where.href} className="link">{r.where.title}</Link></h3>
      {r.words ? <blockquote className="border-l border-edge pl-3 text-sm">&ldquo;{r.words}&rdquo;</blockquote>
        : <p className="text-sm text-muted">The words aren&apos;t shown, because they were removed for sharing personal information.</p>}
      <p className="rounded-md bg-bone px-3 py-2 text-sm"><span className="font-medium text-ink">Why it was removed: </span>{r.reason}</p>
      {r.appeal && (
        <div className="space-y-1 text-sm">
          {r.appeal.details && <p className="whitespace-pre-line"><span className="font-medium text-ink">Your appeal: </span>{r.appeal.details}</p>}
          {r.appeal.state === "waiting" ? <p className="text-muted">An admin hasn&apos;t answered yet.</p>
            : <p><span className="font-medium text-ink">Answer: </span>{r.appeal.reason}</p>}
        </div>
      )}
      {r.can_appeal && !open && <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>Appeal this</button>}
      {r.can_appeal && open && (
        <form className="drop space-y-2" onSubmit={async (e) => {
          e.preventDefault();
          if (sending.current) return;
          sending.current = true;
          setBusy(true);
          setError(null);
          try { await api(`/decisions/${r.id}/appeal`, { method: "POST", body: JSON.stringify({ details: text }) }); onSent(); }
          catch (err) { setError(err instanceof Error ? err.message : "That didn't send. Try again."); }
          finally { sending.current = false; setBusy(false); }
        }}>
          <label htmlFor={`appeal-${r.id}`} className="label">Why should it come back?</label>
          <textarea id={`appeal-${r.id}`} required minLength={10} maxLength={1000} rows={3} autoFocus className="field" value={text} onChange={(e) => setText(e.target.value)} />
          <p className="text-sm text-muted">You can appeal once. Admins read what you write, and on this demo anyone can use the demo admin login, so leave out private details.</p>
          {error && <p role="alert" className="text-sm text-red-ink">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send appeal"}</button>
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
      {r.decided && <p className="meta">Removed {dateTime(r.decided)}</p>}
    </li>
  );
}

/** Your replies and comments that an admin removed. Shows nothing if there are none. */
export function MyRemovals() {
  const [items, setItems] = useState<Removal[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api<Removal[]>("/decisions/mine").then(setItems).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  // Said out loud, so a failed load doesn't look like nothing was removed.
  if (failed) return <p role="alert" className="empty">We couldn&apos;t check whether any of your replies were removed. <button className="link" onClick={load}>Try again</button></p>;
  if (!items?.length) return null;
  return (
    <section aria-labelledby="removals-title" className="space-y-3">
      <h2 id="removals-title" className="section-title">Removed by an admin</h2>
      <ul className="space-y-3">{items.map((r) => <One key={r.id} r={r} onSent={load} />)}</ul>
    </section>
  );
}

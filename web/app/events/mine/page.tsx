"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import { STATUS, when, type Ev } from "@/lib/events";

type Mine = Ev & { hidden: "review" | "removed" | null; waiting: string[] };
const WAITING: Record<string, string> = { edit: "Edit waiting for review", remove: "Removal waiting for review",
  cancel: "Cancellation waiting for review", postpone: "Postponement waiting for review" };

export default function MyEvents() {
  const { session, ready } = useSession();
  const [items, setItems] = useState<Mine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const token = session?.token;
  const admin = !!session?.user.is_admin;
  const load = useCallback(() => {
    setError(null);
    api<Mine[]>("/my-events").then(setItems).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { setItems(null); if (token) load(); }, [token, load]);

  if (!ready) return null;
  if (!session) return <p className="empty mx-auto max-w-md text-center"><Link href="/login" className="link">Sign in</Link> to see your events.</p>;
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader title="My events" action={<div className="flex flex-wrap gap-2"><Link href="/requests" className="btn btn-secondary">My requests</Link><Link href="/events/new" className="btn btn-primary">Add event</Link></div>}>
        <p className="text-sm">{admin ? "Events added or changed on this site, including hidden ones. Open any other event to manage it." : "Events organized by your businesses and groups. New ones waiting for review are in My requests."}</p>
      </PageHeader>
      {error && <p role="alert" className="empty">{error} <button className="link" onClick={load}>Try again</button></p>}
      {!items ? !error && <p className="meta" role="status">Loading your events…</p>
        : !items.length ? <p className="empty">No events here yet.</p>
        : (
          <ul className="space-y-3">
            {items.map((e) => (
              <li key={e.id} className="card space-y-2">
                <div className="flex flex-wrap gap-2">
                  {e.hidden && <span className="tag tag-red">{e.hidden === "review" ? "Hidden, waiting for review" : "Removed"}</span>}
                  {STATUS[e.event_status] && <span className="tag tag-yellow">{STATUS[e.event_status]}</span>}
                  {e.waiting.filter((w) => !(w === "remove" && e.hidden)).map((w) => <span key={w} className="tag tag-yellow">{WAITING[w] ?? w}</span>)}
                </div>
                <h2 className="card-title">{e.hidden ? e.title : <Link href={`/events/${e.id}`} className="link">{e.title}</Link>}</h2>
                <p className="meta">{when(e.starts)}{e.organizer?.name ? ` · ${e.organizer.name}` : ""}</p>
                <div className="flex flex-wrap gap-2">
                  {(!e.hidden || admin) && <Link href={`/events/${e.id}/edit`} className="chip">Edit</Link>}
                  {admin && e.hidden && !e.waiting.includes("remove") && (
                    <button disabled={busy} className="chip" onClick={async () => {
                      setBusy(true);
                      try { await api(`/admin/events/${e.id}/restore`, { method: "POST" }); load(); }
                      catch (err) { setError(err instanceof Error ? err.message : "Couldn't restore it"); }
                      finally { setBusy(false); }
                    }}>Restore</button>
                  )}
                  {admin && e.waiting.length > 0 && <Link href="/admin/queue" className="chip">Open review queue</Link>}
                </div>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { BackLink } from "@/components/BackLink";
import { EventForm } from "@/components/EventForm";
import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { EventForm as Fields, Organizer } from "@/lib/events";

type Waiting = { id: string; action: "create" | "edit"; suggested: boolean; event_id: string | null; event: Fields;
  revisions: number; revised: string | null; repeats: boolean; types: string[]; organizers: Organizer[]; features: Record<string, string> };

const TITLE = { create: "Change your new event", edit: "Change your waiting edit" };

/** Whoever sent a request can keep changing it until an admin decides. The admin sees the latest version. */
export default function EditRequest() {
  const { id } = useParams<{ id: string }>();
  const { session, ready } = useSession();
  const [data, setData] = useState<Waiting | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // Bumped after each save, so the form starts again from what was just stored.
  const [round, setRound] = useState(0);
  const token = session?.token;
  const load = useCallback(() => {
    setError(null);
    return api<Waiting>(`/event-requests/${id}`).then((d) => {
      const o = d.event.organizer;
      // A suggested organizer typed in words isn't in the list, so it's added back for the form.
      const organizers = o.kind === "community" && !d.suggested ? [{ kind: o.kind, id: o.id, name: o.name ?? "Someone else" }, ...d.organizers] : d.organizers;
      setData({ ...d, organizers });
    }).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load this request"));
  }, [id]);
  useEffect(() => { if (token) load(); }, [token, load]);

  if (!ready) return null;
  if (!session) return <p className="empty mx-auto max-w-md text-center"><Link href="/login" className="link">Sign in</Link> to change your request.</p>;
  if (error) return (
    <div className="empty mx-auto max-w-md space-y-3 text-center">
      <p role="alert">{error}</p>
      <Link href="/requests" className="btn btn-secondary">Back to My requests</Link>
    </div>
  );
  if (!data) return <p className="meta text-center" role="status">Loading…</p>;

  return (
    <div className="space-y-8">
      <BackLink href="/requests">My requests</BackLink>
      <PageHeader title={data.suggested ? "Change your suggestion" : TITLE[data.action]}>
        <p className="text-sm">Nothing is public yet. You can change this as often as you like until an admin decides, and they&apos;ll review the latest version.
          {data.action === "edit" && data.event_id && <> The event stays as it is until then: <Link href={`/events/${data.event_id}`} className="link">see it now</Link>.</>}</p>
        {(data.revised || data.revisions > 0) && <p className="meta">Changed {data.revisions === 1 ? "once" : `${data.revisions} times`}{data.revised ? `, last on ${dateTime(data.revised)}` : ""}</p>}
      </PageHeader>
      {saved && <p role="status" className="rounded-md bg-green-wash px-3 py-2 text-sm text-green-ink">{saved}</p>}
      <EventForm key={round} initial={data.event} types={data.types} organizers={data.organizers} features={data.features}
        repeats={data.repeats} creating={data.action === "create"} suggesting={data.suggested} submitLabel="Save changes"
        onSubmit={async (event) => {
          setSaved(null);
          const r = await api<{ message: string }>(`/event-requests/${id}`, { method: "PUT", body: JSON.stringify({ event }) });
          await load();
          setSaved(r.message);
          setRound((n) => n + 1);
        }} />
    </div>
  );
}

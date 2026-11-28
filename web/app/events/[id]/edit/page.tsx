"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { BackLink } from "@/components/BackLink";
import { EventForm } from "@/components/EventForm";
import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import type { EventForm as Fields, Organizer } from "@/lib/events";

type Managed = { event: Fields; version: number; repeats: boolean; hidden: string | null; waiting: string[] };

export default function EditEvent() {
  const { id } = useParams<{ id: string }>();
  const { session, ready } = useSession();
  const [data, setData] = useState<{ page: Managed; types: string[]; organizers: Organizer[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ status: string; message?: string } | null>(null);
  const token = session?.token;
  const load = useCallback(() => {
    setError(null);
    Promise.all([api<Managed>(`/events/${id}/manage`), api<{ types: string[]; organizers: Organizer[] }>("/event-organizers")])
      .then(([page, choices]) => {
        const o = page.event.organizer;
        const organizers = o.kind === "community" ? [{ kind: o.kind, id: o.id, name: o.name ?? "Someone else" }, ...choices.organizers] : choices.organizers;
        setData({ page, ...choices, organizers });
      }).catch((e) => setError(e.message));
  }, [id]);
  useEffect(() => { if (token) load(); }, [token, load]);

  if (!ready) return null;
  if (!session) return <p className="empty mx-auto max-w-md text-center"><Link href="/login" className="link">Sign in</Link> to edit this event.</p>;
  if (error) return <p role="alert" className="empty mx-auto max-w-md">{error} <Link href="/events" className="link">All events</Link></p>;
  if (!data) return <p className="meta text-center" role="status">Loading…</p>;
  if (done) return (
    <div className="empty mx-auto max-w-md space-y-4 text-center">
      <p role="status">{done.status === "live" ? "Saved. The event page is updated." : done.message}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href={`/events/${id}`} className="btn btn-primary">View the event</Link>
        {done.status !== "live" && <Link href="/requests" className="btn btn-secondary">My requests</Link>}
      </div>
    </div>
  );
  const admin = session.user.is_admin;
  const blocked = !admin && (data.page.hidden ? "This event is hidden while it's reviewed, so it can't be edited yet."
    : data.page.waiting.includes("edit") ? "An edit to this event is already waiting for review. You can keep changing it from My requests until an admin decides." : null);
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <BackLink href={`/events/${id}`}>Back to the event</BackLink>
      <PageHeader title="Edit event">
        <p className="text-sm">{admin ? "As an admin, your changes go live right away." : "An admin checks changes first. The event stays as it is until then."}</p>
      </PageHeader>
      {blocked ? <p className="empty">{blocked} <Link href="/requests" className="link">See My requests</Link></p> : (
        <EventForm key={data.page.version} initial={data.page.event} types={data.types} organizers={data.organizers} repeats={data.page.repeats}
          submitLabel={admin ? "Save changes" : "Send changes for review"}
          onSubmit={async (event) => setDone(await api(`/events/${id}`, { method: "PUT", body: JSON.stringify({ event, base_version: data.page.version }) }))} />
      )}
    </div>
  );
}

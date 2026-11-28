"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { BackLink } from "@/components/BackLink";
import { BLANK, EventForm } from "@/components/EventForm";
import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import type { Organizer } from "@/lib/events";

type Choices = { types: string[]; organizers: Organizer[] };

function NewEvent() {
  const { session, ready } = useSession();
  const params = useSearchParams();
  const requestId = params.get("request");
  const wantsToSuggest = params.get("suggest") === "1";
  const [choices, setChoices] = useState<Choices | null>(null);
  const [others, setOthers] = useState<Choices | null>(null);
  const [asked, setAsked] = useState<{ details?: string; business_id?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ status: string; id: string; message?: string } | null>(null);
  const token = session?.token;
  const admin = !!session?.user.is_admin;

  useEffect(() => {
    if (!token) return;
    api<Choices>("/event-organizers").then(setChoices).catch((e) => setError(e.message));
  }, [token]);
  // Anyone signed in can suggest an event. Admins publish directly, so they never need to.
  const suggesting = !admin && !!choices && (wantsToSuggest || !choices.organizers.length);
  useEffect(() => {
    if (!token || !suggesting) return;
    api<Choices>("/event-suggestions/choices").then(setOthers).catch((e) => setError(e.message));
  }, [token, suggesting]);
  // An admin answering a text-only request sees what was asked while filling in the form.
  useEffect(() => {
    if (!token || !admin || !requestId) return;
    api<{ id: string; details?: string; business_id?: string }[]>("/admin/queue?kind=event")
      .then((items) => setAsked(items.find((i) => i.id === requestId) ?? null)).catch(() => setAsked(null));
  }, [token, admin, requestId]);

  if (!ready) return null;
  if (!session) return <p className="empty mx-auto max-w-md text-center"><Link href="/login" className="link">Sign in</Link> to add or suggest an event.</p>;
  if (error) return <p role="alert" className="empty mx-auto max-w-md">{error}</p>;
  if (!choices || (suggesting && !others) || (requestId && admin && !asked && !done)) return <p className="meta text-center" role="status">Loading…</p>;
  if (done) return (
    <div className="empty mx-auto max-w-md space-y-4 text-center">
      <p role="status">{done.status === "live" ? "Your event is published." : done.message}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {done.status === "live" ? <Link href={`/events/${done.id}`} className="btn btn-primary">View the event</Link>
          : <Link href="/requests" className="btn btn-primary">Follow it in My requests</Link>}
        <Link href="/events" className="btn btn-secondary">All events</Link>
      </div>
    </div>
  );
  const shown = suggesting ? others! : choices;
  const from = choices.organizers.find((o) => o.kind === "business" && o.id === asked?.business_id);
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <BackLink href="/events">All events</BackLink>
      <PageHeader title={suggesting ? "Suggest an event" : "Add an event"}>
        <p className="text-sm">{admin ? "As an admin, your event is published right away."
          : suggesting ? "Know about something happening in Fergie? An admin checks every suggestion before it appears. Once it's listed, use Report a mistake to ask for changes."
          : "An admin checks every new event before it appears."}</p>
        {!admin && !!choices.organizers.length && (
          <p className="text-sm">{suggesting ? <Link href="/events/new" className="tap link">Add one for your own business or group instead</Link>
            : <Link href="/events/new?suggest=1" className="tap link">Suggest an event someone else is running</Link>}</p>
        )}
      </PageHeader>
      {asked && <p className="rounded-md bg-blue-wash px-3 py-2 text-sm text-blue-ink"><strong>The request: </strong>{asked.details}</p>}
      <EventForm key={suggesting ? "suggest" : "add"} initial={{ ...BLANK, ...(from ? { organizer: from } : {}) }} types={shown.types}
        organizers={shown.organizers} suggesting={suggesting}
        submitLabel={admin ? "Publish event" : suggesting ? "Send suggestion" : "Send for review"}
        onSubmit={async (event) => setDone(await api(suggesting ? "/event-suggestions" : "/events",
          { method: "POST", body: JSON.stringify(suggesting ? { event } : { event, request_id: asked ? requestId : null }) }))} />
    </div>
  );
}

export default function NewEventPage() {
  return <Suspense fallback={null}><NewEvent /></Suspense>;
}

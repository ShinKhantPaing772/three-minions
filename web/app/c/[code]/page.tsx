"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { type DoorAnswer, DoorResult } from "@/components/DoorResult";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import { timeOnly } from "@/lib/events";
import { people } from "@/lib/tickets";

type Scanned = { event: { id: string; title: string }; closed: string | null; code: string; shown_code: string; name: string;
  party: number; status: "active" | "cancelled"; checked_in: string | null };

/** What a ticket's QR code opens in a phone's own camera app. Whoever runs the event can check the ticket in;
 *  anyone else learns only that it's a Fergie ticket. */
export default function ScannedTicket() {
  const { code } = useParams<{ code: string }>();
  const { session, ready } = useSession();
  const [ticket, setTicket] = useState<Scanned | null | undefined>(undefined);
  const [answer, setAnswer] = useState<DoorAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = session?.token;

  useEffect(() => {
    if (!ready) return;
    if (!token) { setTicket(null); return; }
    api<Scanned>(`/door-codes/${encodeURIComponent(code)}`).then(setTicket).catch(() => setTicket(null));
  }, [ready, token, code]);

  if (ticket === undefined) return <p className="meta text-center" role="status">Opening the ticket…</p>;
  if (ticket === null) return (
    <div className="empty mx-auto max-w-md space-y-3 text-center">
      <p className="font-medium text-ink">This is a ticket for an event on Fergie.</p>
      <p>Show it at the door, where the organizer scans it.</p>
      {session ? <p className="meta">It isn&apos;t for an event you run.</p>
        : <p className="text-sm">Running the event? <Link href={`/login?next=/c/${encodeURIComponent(code)}`} className="link">Sign in</Link> to check people in.</p>}
    </div>
  );

  const ready_ = ticket.status === "active" && !ticket.checked_in && !ticket.closed;
  return (
    <div className="mx-auto max-w-md space-y-5">
      <p className="meta">Door check-in · <Link href={`/events/${ticket.event.id}`} className="link">{ticket.event.title}</Link></p>
      {answer ? <DoorResult answer={answer} /> : (
        <div className="card space-y-2">
          <p className="text-2xl font-bold text-ink">{ticket.name}</p>
          <p className="text-lg">{people(ticket.party)}</p>
          <p className="font-mono text-sm">{ticket.shown_code}</p>
          {ticket.status !== "active" && <p className="rounded-md bg-red-wash px-3 py-2 text-sm font-medium text-red-ink">This ticket was cancelled.</p>}
          {ticket.checked_in && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">Already checked in at {timeOnly(ticket.checked_in)}</p>}
          {ticket.closed && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">Check-in is closed. {ticket.closed}.</p>}
        </div>
      )}
      {ready_ && !answer && (
        <button type="button" disabled={busy} className="btn btn-primary w-full justify-center" onClick={async () => {
          setBusy(true); setError(null);
          try { setAnswer(await api<DoorAnswer>(`/events/${ticket.event.id}/check-in`, { method: "POST", body: JSON.stringify({ text: ticket.code }) })); }
          catch (e) { setError(e instanceof Error ? e.message : "That didn't go through. Try again."); }
          finally { setBusy(false); }
        }}>{busy ? "Checking in…" : `Check in ${people(ticket.party)}`}</button>
      )}
      {error && <p role="alert" className="rounded-md bg-red-wash px-3 py-2 text-sm text-red-ink">{error}</p>}
      <Link href={`/events/${ticket.event.id}/door`} className="btn btn-secondary w-full justify-center">Open the door page to keep scanning</Link>
    </div>
  );
}

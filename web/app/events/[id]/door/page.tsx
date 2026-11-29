"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { BackLink } from "@/components/BackLink";
import { type DoorAnswer, type DoorCounts, DoorResult } from "@/components/DoorResult";
import { DoorScanner } from "@/components/DoorScanner";
import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import { when } from "@/lib/events";
import type { TicketEvent } from "@/lib/tickets";

type Door = { event: TicketEvent; registration: boolean; closed: string | null; counts: DoorCounts };

/** For an event's organizer or an admin: scan or type ticket codes at the door. Totals only, never a list of who registered. */
export default function DoorPage() {
  const { id } = useParams<{ id: string }>();
  const { session, ready } = useSession();
  const [door, setDoor] = useState<Door | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<DoorAnswer | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const token = session?.token;

  const load = useCallback(() => {
    setError(null);
    api<Door>(`/events/${id}/door`).then(setDoor).catch((e: Error) => setError(e.message));
  }, [id]);
  useEffect(() => { if (token) load(); }, [token, load]);

  const send = useCallback(async (path: string, body: object) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const r = await api<DoorAnswer>(path, { method: "POST", body: JSON.stringify(body) });
      setAnswer(r);
      if (r.counts) setDoor((d) => d && { ...d, counts: r.counts! });
      navigator.vibrate?.(r.result === "checked_in" ? 90 : [70, 60, 70]);
    } catch (e) {
      setAnswer(null);
      setError(e instanceof Error ? e.message : "That didn't go through. Try again.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, []);
  const scan = useCallback((text: string) => send(`/events/${id}/check-in`, { text }), [send, id]);

  if (!ready) return null;
  if (!session) return <p className="empty mx-auto max-w-md text-center"><Link href={`/login?next=/events/${id}/door`} className="link">Sign in</Link> to check people in.</p>;
  if (!door) return error
    ? <div className="empty mx-auto max-w-md space-y-3 text-center"><p role="alert">{error}</p><Link href={`/events/${id}`} className="link">Back to the event</Link></div>
    : <p className="meta text-center" role="status">Loading…</p>;

  const c = door.counts;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <BackLink href={`/events/${id}`}>Back to the event</BackLink>
      <PageHeader eyebrow="Door check-in" title={door.event.title}>
        <p className="text-sm">{when(door.event.starts)}{door.event.place ? ` · ${door.event.place}` : ""}</p>
      </PageHeader>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card !py-3"><dt className="meta">Checked in</dt><dd className="text-2xl font-semibold text-ink">{c.checked_in_people} <span className="text-base font-normal">of {c.people} people</span></dd></div>
        <div className="card !py-3"><dt className="meta">Registrations in</dt><dd className="text-2xl font-semibold text-ink">{c.checked_in_signups} <span className="text-base font-normal">of {c.signups}</span></dd></div>
        {c.capacity !== null && <div className="card !py-3"><dt className="meta">Spots left</dt><dd className="text-2xl font-semibold text-ink">{c.spots_left} <span className="text-base font-normal">of {c.capacity}</span></dd></div>}
      </dl>

      {door.closed ? (
        <p className="rounded-md bg-yellow-wash px-4 py-3 text-sm font-medium text-yellow-ink">Check-in is closed. {door.closed}.</p>
      ) : (
        <>
          {!door.registration && <p className="rounded-md bg-bone px-4 py-3 text-sm">Registration is turned off for this event. Tickets people already have still check in.</p>}
          <DoorScanner onScan={scan} paused={busy} />
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { scan(typed.trim()); setTyped(""); } }}>
            <div className="min-w-0 flex-1">
              <label htmlFor="door-code" className="label">Or type the code under the QR code</label>
              <input id="door-code" className="field font-mono uppercase" placeholder="7KQ4-M2XD" autoCapitalize="characters" autoComplete="off" spellCheck={false}
                maxLength={20} value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
            <button disabled={busy || !typed.trim()} className="btn btn-primary">Check in</button>
          </form>
          {answer && <DoorResult answer={answer} busy={busy} onUndo={answer.code ? () => send(`/events/${id}/check-in/undo`, { code: answer.code }) : undefined} />}
          {error && <p role="alert" className="rounded-md bg-red-wash px-3 py-2 text-sm text-red-ink">{error}</p>}
          <p className="meta">
            On an iPhone you can also scan tickets with the Camera app. Each one opens here, ready to check in, as long as you&apos;re signed in.
            Fergie never shows a list of who registered: you see a name only when you scan its ticket.
          </p>
        </>
      )}
    </div>
  );
}

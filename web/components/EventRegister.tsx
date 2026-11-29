"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { forgetTicket, keepTicket, keptTickets, people, ticketPath, type RegistrationStatus, type Ticket } from "@/lib/tickets";

import { useSession } from "./useSession";

/** Registering for an event: a ticket with a QR code for the door. Anyone can register, with or without an account. */
export function EventRegister({ id, status: initial, isFree }: { id: string; status: RegistrationStatus; isFree: boolean }) {
  const { session, ready } = useSession();
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  // A ticket for this event that this browser or account already holds.
  const [held, setHeld] = useState<string | null>(null);
  const [another, setAnother] = useState(false);
  const [name, setName] = useState("");
  const [party, setParty] = useState(1);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const token = session?.token;

  useEffect(() => {
    if (session) setName((now) => now || session.user.display_name);
  }, [session]);

  useEffect(() => {
    let live = true;
    setHeld(null);
    (async () => {
      const mine = token ? await api<Ticket[]>("/my-tickets").catch(() => []) : [];
      const own = mine.find((t) => t.event?.id === id && t.status === "active");
      if (own?.token) { if (live) setHeld(own.token); return; }
      for (const k of keptTickets().filter((k) => k.event_id === id)) {
        const t = await api<Ticket>(`/tickets/${k.token}`).catch(() => null);
        // Kept before account tickets stopped being kept here: it belongs in the account, not this browser.
        if (t?.account) { forgetTicket(k.token); continue; }
        if (t?.status === "active") { if (live) setHeld(k.token); return; }
      }
    })();
    return () => { live = false; };
  }, [token, id]);

  const most = Math.max(1, Math.min(status.party_max, status.spots_left ?? status.party_max));
  const left = status.spots_left === null ? null
    : status.spots_left === 0 ? "No spots left" : `${status.spots_left.toLocaleString("en-CA")} of ${status.capacity!.toLocaleString("en-CA")} spots left`;

  async function register(e: React.FormEvent) {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true); setError(null);
    try {
      const t = await api<Ticket>(`/events/${id}/registrations`, { method: "POST", body: JSON.stringify({ name: name.trim(), party }) });
      // Signed in, the ticket lives in the account; only a guest's ticket is kept in this browser.
      if (!session) keepTicket(t.token!, id);
      router.push(ticketPath(t.token!));
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't go through. Try again.");
      api<RegistrationStatus>(`/events/${id}/registration`).then(setStatus).catch(() => {});
      sending.current = false;
      setBusy(false);
    }
  }

  const showForm = status.open && ready && (!held || (another && !session));

  return (
    <section className="card space-y-4" aria-labelledby="register-heading">
      <div>
        <h2 id="register-heading" className="section-title">Register to come</h2>
        <p className="mt-1 text-base font-medium text-ink">
          {left ?? (status.people ? `${people(status.people)} registered` : "Registration is open")}
        </p>
        <span className="meta block">
          You get a ticket with a QR code to show at the door. {isFree ? "" : "Registering holds a spot; you pay the organizer, not this site."}
        </span>
      </div>

      {!status.open && <p className="rounded-md bg-bone px-3 py-2 text-sm font-medium text-ink">{status.closed}</p>}

      {held && (
        <div className="flex flex-wrap items-center gap-3">
          <Link href={ticketPath(held)} className="btn btn-primary">Open your ticket</Link>
          <span className="text-sm">You&apos;re registered.</span>
          {status.open && !session && !another && (
            <button type="button" className="link text-sm" onClick={() => setAnother(true)}>Register someone else</button>
          )}
        </div>
      )}

      {showForm && (
        <form className="space-y-4" onSubmit={register}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <div>
              <label htmlFor="reg-name" className="label">Name for the ticket</label>
              <input id="reg-name" required maxLength={60} autoComplete="name" className="field" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="reg-party" className="label">People</label>
              <select id="reg-party" className="field" value={party} onChange={(e) => setParty(Number(e.target.value))}>
                {Array.from({ length: most }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? "Just me" : `${n}, me included`}</option>)}
              </select>
            </div>
          </div>
          <p className="meta">
            The organizer sees this name only when they scan your ticket at the door, so a first name is plenty.
            {session ? " The ticket is also saved to My tickets." : " No account needed."}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={busy} className="btn btn-primary">{busy ? "Registering…" : "Register"}</button>
            {!session && ready && <Link href={`/login?next=/events/${id}`} className="link text-sm">Sign in first to keep it with your account</Link>}
          </div>
        </form>
      )}
      {error && <p role="alert" className="rounded-md bg-red-wash px-3 py-2 text-sm text-red-ink">{error}</p>}
    </section>
  );
}

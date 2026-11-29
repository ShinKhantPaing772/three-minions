"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import { STATUS, when } from "@/lib/events";
import { forgetTicket, keptTickets, people, ticketPath, type Ticket } from "@/lib/tickets";

const over = (t: Ticket) => !t.event || Date.parse(t.event.ends || t.event.starts) < Date.now();
const upcoming = (t: Ticket) => t.status === "active" && !over(t) && t.event?.event_status !== "cancelled" && !t.event?.unavailable;

/** Tickets from this account, plus any this browser remembers. Nobody else's. */
export default function MyTickets() {
  const { session, ready } = useSession();
  const [list, setList] = useState<Ticket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const token = session?.token;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    setList(null); setError(null);
    (async () => {
      try {
        const mine = token ? await api<Ticket[]>("/my-tickets") : [];
        const seen = new Set(mine.map((t) => t.token));
        const kept = await Promise.all(keptTickets().filter((k) => !seen.has(k.token)).map(async (k): Promise<Ticket | null> => {
          try {
            const t = await api<Ticket>(`/tickets/${k.token}`);
            // An account's ticket kept here before this rule: it shows from the account at sign-in instead.
            if (t.account) { forgetTicket(k.token); return null; }
            return { ...t, token: k.token };
          } catch (e) { if (e instanceof Error && /No ticket/.test(e.message)) forgetTicket(k.token); return null; }
        }));
        if (live) setList([...mine, ...kept.filter((t): t is Ticket => t !== null)]);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : "Your tickets didn't load. Try again.");
      }
    })();
    return () => { live = false; };
  }, [ready, token]);

  const soon = (list ?? []).filter(upcoming).sort((a, b) => Date.parse(a.event!.starts) - Date.parse(b.event!.starts));
  const rest = (list ?? []).filter((t) => !upcoming(t)).sort((a, b) => Date.parse(b.event?.starts ?? "0") - Date.parse(a.event?.starts ?? "0"));

  return (
    <div className="space-y-8">
      <PageHeader title="My tickets">
        <p className="text-sm">
          {session ? "Tickets you got while signed in, on any device, plus any this browser keeps from registering without an account."
            : <>This browser keeps the tickets you got here without an account, until you forget them. <Link href="/login?next=/tickets" className="link">Sign in</Link> to see the ones you got while signed in.</>}
        </p>
      </PageHeader>
      {error && <p role="alert" className="empty">{error}</p>}
      {!list ? !error && <p className="meta" role="status">Loading your tickets…</p>
        : !list.length ? (
          <p className="empty">No tickets yet. Events that take registrations have a Register button. <Link href="/events" className="link">See events</Link></p>
        ) : (
          <>
            <TicketList title="Coming up" tickets={soon} empty="Nothing coming up." />
            {rest.length > 0 && <TicketList title="Past and cancelled" tickets={rest} />}
          </>
        )}
    </div>
  );
}

function TicketList({ title, tickets, empty }: { title: string; tickets: Ticket[]; empty?: string }) {
  return (
    <section className="space-y-3" aria-label={title}>
      <h2 className="section-title">{title}</h2>
      {!tickets.length ? <p className="meta">{empty}</p> : (
        <ul className="space-y-3">
          {tickets.map((t) => (
            <li key={t.code} className="card flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap gap-2">
                  {t.status === "cancelled" && <span className="tag tag-red">Ticket cancelled</span>}
                  {t.checked_in && <span className="tag tag-plain">Checked in</span>}
                  {t.event && STATUS[t.event.event_status] && <span className={`tag ${t.event.event_status === "cancelled" ? "tag-red" : "tag-yellow"}`}>{STATUS[t.event.event_status]}</span>}
                </div>
                <h3 className="card-title break-words">{t.event?.title ?? "An event no longer on Fergie"}</h3>
                <p className="meta">{t.event ? when(t.event.starts) : ""}{t.event?.place ? ` · ${t.event.place}` : ""} · {people(t.party)}</p>
              </div>
              {t.token && <Link href={ticketPath(t.token)} className="btn btn-secondary">Open ticket</Link>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

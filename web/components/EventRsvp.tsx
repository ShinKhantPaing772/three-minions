"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";

import { useSession } from "./useSession";

export type RsvpCounts = { going: number; interested: number };
type Answer = "going" | "interested";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-CA")} ${n === 1 ? one : many}`;

/** How many neighbours are going, and your own answer. Totals only: nobody's name is ever shown. */
export function EventRsvp({ id, counts: initial, open, ended, organizerRsvp, registration = false }: {
  id: string; counts: RsvpCounts; open: boolean; ended: boolean; organizerRsvp: boolean;
  /** The event takes registrations, so registering stands in for "I'm going" and only Interested is left here. */
  registration?: boolean;
}) {
  const { session, ready } = useSession();
  const [counts, setCounts] = useState(initial);
  const [mine, setMine] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = session?.token;

  useEffect(() => {
    setMine(null);
    if (token) api<{ status: Answer | null; counts: RsvpCounts }>(`/events/${id}/rsvp`)
      .then((r) => { setMine(r.status); setCounts(r.counts); }).catch(() => {});
  }, [token, id]);

  async function answer(next: Answer) {
    setBusy(true); setError(null);
    try {
      // Pressing your current answer again takes it back.
      const r = next === mine
        ? await api<{ status: null; counts: RsvpCounts }>(`/events/${id}/rsvp`, { method: "DELETE" })
        : await api<{ status: Answer; counts: RsvpCounts }>(`/events/${id}/rsvp`, { method: "PUT", body: JSON.stringify({ status: next }) });
      setMine(r.status); setCounts(r.counts);
    } catch (e) { setError(e instanceof Error ? e.message : "That didn't save. Try again."); }
    finally { setBusy(false); }
  }

  const going = registration ? 0 : counts.going;
  const total = going + counts.interested;
  if (!open && !total) return null;
  const summary = total
    ? [going && plural(going, ended ? "said they'd go" : "going", ended ? "said they'd go" : "going"),
      counts.interested && plural(counts.interested, ended ? "was interested" : "interested", ended ? "were interested" : "interested")].filter(Boolean).join(" · ")
    : "Nobody has said yet.";
  const answers: Answer[] = registration ? ["interested"] : ["going", "interested"];

  return (
    <section className="card space-y-3 text-sm" aria-labelledby="rsvp-heading">
      <div>
        <h2 id="rsvp-heading" className="section-title">{registration ? "Interested" : "Who's going"}</h2>
        <p className="mt-1 text-base font-medium text-ink" aria-live="polite">{summary}</p>
        <span className="meta block">Counts from Fergie residents. Names are never shown.</span>
      </div>
      {open && ready && (session ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Your answer">
            {answers.map((a) => (
              <button key={a} type="button" disabled={busy} aria-pressed={mine === a} onClick={() => answer(a)}
                className={`chip ${mine === a ? "chip-on" : ""}`}>{a === "going" ? "I'm going" : "Interested"}</button>
            ))}
          </div>
          <p className="meta">
            {mine ? "Press it again to take it back. " : ""}
            {registration ? "This doesn't hold a spot. Register above for that."
              : organizerRsvp ? "This doesn't book a place. Use the organizer's RSVP for that." : "This doesn't book a place; it tells neighbours how many are coming."}
          </p>
        </div>
      ) : (
        <p><Link href={`/login?next=/events/${id}`} className="link">Sign in</Link> to say you&apos;re {registration ? "interested" : "going"}.</p>
      ))}
      {error && <p role="alert" className="text-red-ink">{error}</p>}
    </section>
  );
}

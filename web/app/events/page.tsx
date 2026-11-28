import type { Metadata } from "next";
import Link from "next/link";

import { serverApi } from "@/lib/api";

export const metadata: Metadata = { title: "Events", description: "What's on in Fergie, and who's making it happen." };

type Ref = { kind: string; id: string; name?: string | null } | null;
type Ev = { id: string; title: string; starts: string; ends?: string; location_text?: string; description?: string;
  is_free?: boolean; event_status: string; previous_starts?: string | null; rsvp_url?: string | null; online_url?: string | null;
  venue: Ref; organizer: Ref };

const STATUS: Record<string, string> = { cancelled: "Cancelled", postponed: "Postponed", rescheduled: "New date", moved_online: "Now online" };
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });
const href = (r: Ref) => (r?.kind === "business" ? `/businesses/${r.id}` : null);

export default async function Events() {
  const events = await serverApi<Ev[]>("/events");
  const weekEnd = Date.now() + 7 * 864e5;
  const soon = events.filter((e) => Date.parse(e.starts) < weekEnd);
  const later = events.filter((e) => Date.parse(e.starts) >= weekEnd);
  const list = (items: Ev[]) => (
    <ul className="space-y-3">
      {items.map((e) => (
        <li key={e.id} className="rounded-lg border border-black/10 dark:border-white/15 p-4">
          <p className="text-sm opacity-70">{when(e.starts)}{e.location_text ? ` · ${e.location_text}` : ""}</p>
          <p className="font-medium">{e.title} {STATUS[e.event_status] && <span className="ml-1 rounded bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-xs">{STATUS[e.event_status]}</span>}</p>
          {e.previous_starts && <p className="text-xs opacity-70">Was {when(e.previous_starts)}</p>}
          <p className="text-sm mt-1">{e.description}</p>
          <p className="text-sm mt-1">
            {e.organizer?.name && <>By {href(e.organizer) ? <Link href={href(e.organizer)!} className="underline">{e.organizer.name}</Link> : e.organizer.name}. </>}
            {e.is_free ? "Free. " : ""}
            {e.rsvp_url && <a href={e.rsvp_url} rel="noopener" className="underline">RSVP with the organizer</a>}
            {e.online_url && <> <a href={e.online_url} rel="noopener" className="underline">Join online</a></>}
          </p>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Events</h1>
      <section className="space-y-3"><h2 className="font-semibold">This week</h2>{soon.length ? list(soon) : <p className="text-sm opacity-70">Nothing listed this week.</p>}</section>
      <section className="space-y-3"><h2 className="font-semibold">Coming up</h2>{list(later)}</section>
    </div>
  );
}

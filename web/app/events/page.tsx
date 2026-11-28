import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Events", description: "What's on in Fergie, and who's making it happen.", path: "/events" });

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
        <li key={e.id} data-reveal data-free={e.is_free ? "yes" : "no"} className="card card-hover space-y-2">
          <p className="eyebrow">{when(e.starts)}{e.location_text ? ` · ${e.location_text}` : ""}</p>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="card-title">{e.title}</h3>
            {STATUS[e.event_status] && <span className={`tag ${e.event_status === "cancelled" ? "tag-red" : "tag-yellow"}`}>{STATUS[e.event_status]}</span>}
            {e.is_free && <span className="tag tag-green">Free</span>}
          </div>
          {e.previous_starts && <p className="meta">Was {when(e.previous_starts)}</p>}
          <p className="text-sm">{e.description}</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {e.organizer?.name && <span className="text-muted">By {href(e.organizer) ? <Link href={href(e.organizer)!} className="link">{e.organizer.name}</Link> : e.organizer.name}</span>}
            {e.rsvp_url && <a href={e.rsvp_url} rel="noopener" className="link">RSVP with the organizer</a>}
            {e.online_url && <a href={e.online_url} rel="noopener" className="link">Join online</a>}
          </p>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="events mx-auto max-w-4xl space-y-12">
      <PageHeader eyebrow="Around town" title="Events"
        action={<label className="chip cursor-pointer select-none"><input id="free-only" type="checkbox" className="accent-ink" />Free events only</label>} />
      <section className="space-y-4"><h2 className="section-title">This week</h2>{soon.length ? list(soon) : <p className="empty">Nothing listed this week.</p>}
        {soon.length > 0 && !soon.some((e) => e.is_free) && <p className="empty only-free-note">No free events this week.</p>}</section>
      <section className="space-y-4"><h2 className="section-title">Coming up</h2>{list(later)}
        {!later.some((e) => e.is_free) && <p className="empty only-free-note">No free events coming up.</p>}</section>
    </div>
  );
}

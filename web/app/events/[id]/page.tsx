import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { Icon } from "@/components/Icon";
import { ShareButton } from "@/components/ShareButton";
import { serverApiIfFound } from "@/lib/api";
import { hasEnded, longWhen, repeats, sameDay, STATUS, timeOnly, when, type Ev } from "@/lib/events";
import { clip, pageMeta, SITE_URL } from "@/lib/site";

const load = (id: string) => serverApiIfFound<Ev>(`/events/${encodeURIComponent(id)}`);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const e = await load((await params).id);
  if (!e) return { title: "Event not found" };
  const state = STATUS[e.event_status] ? `${STATUS[e.event_status]}. ` : "";
  return pageMeta({ title: e.title, path: `/events/${e.id}`, type: "article",
    description: clip(`${state}${longWhen(e.starts)}${e.location_text ? `, ${e.location_text}` : ""}. ${e.description ?? ""}`) });
}

const SCHEMA_STATUS: Record<string, string> = { scheduled: "EventScheduled", cancelled: "EventCancelled", postponed: "EventPostponed",
  rescheduled: "EventRescheduled", moved_online: "EventMovedOnline" };
const SCHEMA_MODE: Record<string, string> = { in_person: "OfflineEventAttendanceMode", online: "OnlineEventAttendanceMode", mixed: "MixedEventAttendanceMode" };

/** schema.org data, built only from what the event record says. */
function jsonLd(e: Ev) {
  const online = e.online_url ? { "@type": "VirtualLocation", url: e.online_url } : null;
  const place = e.location_text && e.attendance_mode !== "online"
    ? { "@type": "Place", name: e.venue?.name ?? e.location_text, address: `${e.location_text}, Fergie, ON` } : null;
  const where = [place, online].filter(Boolean);
  return {
    "@context": "https://schema.org", "@type": "Event", name: e.title, url: `${SITE_URL}/events/${e.id}`,
    description: e.description ?? undefined, startDate: e.starts, endDate: e.ends ?? undefined,
    previousStartDate: e.previous_starts?.length ? e.previous_starts : undefined,
    eventStatus: SCHEMA_STATUS[e.event_status] ? `https://schema.org/${SCHEMA_STATUS[e.event_status]}` : undefined,
    eventAttendanceMode: e.attendance_mode && SCHEMA_MODE[e.attendance_mode] ? `https://schema.org/${SCHEMA_MODE[e.attendance_mode]}` : undefined,
    location: where.length > 1 ? where : where[0] ?? undefined,
    organizer: e.organizer?.name ? { "@type": "Organization", name: e.organizer.name } : undefined,
    isAccessibleForFree: e.is_free,
    offers: e.tickets?.length ? e.tickets.map((t) => ({ "@type": "Offer", name: t.name, price: t.price, priceCurrency: t.currency })) : undefined,
  };
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const e = await load((await params).id);
  if (!e) notFound();
  const ended = hasEnded(e);
  // Nobody should be sent to sign up for something that's off or over.
  const off = ended || e.event_status === "cancelled" || e.event_status === "postponed";
  const series = repeats(e);
  const business = e.organizer?.kind === "business" ? `/businesses/${e.organizer.id}` : null;

  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(e)).replace(/</g, "\\u003c") }} />
      <BackLink href="/events">All events</BackLink>
      <header className="space-y-3 border-b border-line pb-6">
        <div className="flex flex-wrap gap-2">
          {STATUS[e.event_status] && <span className={`tag ${e.event_status === "cancelled" ? "tag-red" : "tag-yellow"}`}>{STATUS[e.event_status]}</span>}
          {ended && <span className="tag tag-plain">This date has passed</span>}
          {e.is_free && <span className="tag tag-green">Free</span>}
          {e.type && <span className="tag tag-plain">{e.type.replace(/_/g, " ")}</span>}
        </div>
        <h1 className="page-title">{e.title}</h1>
      </header>

      {e.event_status === "cancelled" && <p className="rounded-lg bg-red-wash px-4 py-3 text-sm font-medium text-red-ink">This event is cancelled.</p>}
      {e.event_status === "postponed" && <p className="rounded-lg bg-yellow-wash px-4 py-3 text-sm font-medium text-yellow-ink">This event is postponed. Check with the organizer before making plans.</p>}
      {e.description && <p className="lede">{e.description}</p>}

      <dl className="card divide-y divide-line !py-2">
        <Row label={e.event_status === "postponed" || e.event_status === "cancelled" ? "Listed date" : "When"}>
          {longWhen(e.starts)}{e.ends ? ` to ${sameDay(e.starts, e.ends) ? timeOnly(e.ends) : longWhen(e.ends)}` : ""}
        </Row>
        {!!e.previous_starts?.length && <Row label="Was">{e.previous_starts.map(when).join(", then ")}</Row>}
        {series && <Row label="Repeats">{series.rule}{series.skips && <span className="meta block">{series.skips}</span>}</Row>}
        {e.location_text && <Row label="Where">{e.location_text}</Row>}
        {e.attendance_mode === "online" && !e.location_text && <Row label="Where">Online</Row>}
        {e.attendance_mode === "mixed" && <Row label="How to attend">In person or online</Row>}
        {e.age_range && <Row label="Ages">{e.age_range}</Row>}
        {e.organizer?.name && <Row label="Organizer">{business ? <Link href={business} className="link">{e.organizer.name}</Link> : e.organizer.name}</Row>}
        {!!e.tickets?.length && (
          <Row label="Listed prices">
            <ul>{e.tickets.map((t) => <li key={t.name}>{t.name}: {t.price === 0 ? "Free" : `$${t.price} ${t.currency}`}{t.availability === "sold_out" ? " (sold out)" : ""}</li>)}</ul>
          </Row>
        )}
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        {!off && e.rsvp_url && <a href={e.rsvp_url} rel="noopener" className="btn btn-primary"><Icon name="calendar" />RSVP with the organizer</a>}
        {!off && e.online_url && <a href={e.online_url} rel="noopener" className="btn btn-secondary"><Icon name="globe" />Join online</a>}
        <ShareButton title={e.title} />
      </div>
    </article>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr]">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-sm text-ink">{children}</dd>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { EventComments } from "@/components/EventComments";
import { EventFacts, EventOffers } from "@/components/EventFacts";
import { EventManage } from "@/components/EventManage";
import { EventRegister } from "@/components/EventRegister";
import { EventRsvp } from "@/components/EventRsvp";
import { ReportEvent } from "@/components/ReportEvent";
import { Icon } from "@/components/Icon";
import { ShareButton } from "@/components/ShareButton";
import { serverApi, serverApiIfFound } from "@/lib/api";
import { refHref } from "@/lib/community";
import { dateTime } from "@/lib/format";
import { FIELD_NAMES, hasEnded, longWhen, placeName, repeats, STATUS, type Comment, type Ev, type Unavailable, when } from "@/lib/events";
import { clip, pageMeta, SITE_URL } from "@/lib/site";

const load = (id: string) => serverApiIfFound<Ev | Unavailable>(`/events/${encodeURIComponent(id)}`);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const e = await load((await params).id);
  if (!e) return { title: "Event not found" };
  if ("unavailable" in e) return { title: "Event unavailable", robots: { index: false } };
  const state = STATUS[e.event_status] ? `${STATUS[e.event_status]}. ` : "";
  return pageMeta({ title: e.title, path: `/events/${e.id}`, type: "article",
    description: clip(`${state}${longWhen(e.starts)}${placeName(e) ? `, ${placeName(e)}` : ""}. ${e.description ?? ""}`) });
}

const SCHEMA_STATUS: Record<string, string> = { scheduled: "EventScheduled", cancelled: "EventCancelled", postponed: "EventPostponed",
  rescheduled: "EventRescheduled", moved_online: "EventMovedOnline" };
const SCHEMA_MODE: Record<string, string> = { in_person: "OfflineEventAttendanceMode", online: "OnlineEventAttendanceMode", mixed: "MixedEventAttendanceMode" };

/** schema.org data, built only from what the event record says. */
function jsonLd(e: Ev) {
  const online = e.online_url ? { "@type": "VirtualLocation", url: e.online_url } : null;
  const street = e.venue?.street;
  const place = placeName(e) && e.attendance_mode !== "online"
    ? { "@type": "Place", name: e.venue?.name ?? e.location_text,
        address: e.location_text ? `${e.location_text}, Fergie, ON`
          : { "@type": "PostalAddress", streetAddress: street ?? undefined, addressLocality: "Fergie", addressRegion: "ON", addressCountry: "CA" } } : null;
  const where = [place, online].filter(Boolean);
  return {
    "@context": "https://schema.org", "@type": "Event", name: e.title, url: `${SITE_URL}/events/${e.id}`,
    description: e.description ?? undefined, startDate: e.starts, endDate: e.ends ?? undefined,
    previousStartDate: e.previous_starts?.length ? e.previous_starts : undefined,
    eventStatus: SCHEMA_STATUS[e.event_status] ? `https://schema.org/${SCHEMA_STATUS[e.event_status]}` : undefined,
    eventAttendanceMode: e.attendance_mode && SCHEMA_MODE[e.attendance_mode] ? `https://schema.org/${SCHEMA_MODE[e.attendance_mode]}` : undefined,
    location: where.length > 1 ? where : where[0] ?? undefined,
    organizer: e.organizer?.name ? { "@type": "Organization", name: e.organizer.name } : undefined,
    performer: e.performers?.length ? e.performers.map((p) => ({ "@type": "PerformingGroup", name: p.name })) : undefined,
    isAccessibleForFree: e.is_free,
    offers: e.tickets?.length ? e.tickets.map((t) => ({ "@type": "Offer", name: t.name, price: t.price, priceCurrency: t.currency })) : undefined,
  };
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const e = await load((await params).id);
  if (!e) notFound();
  if ("unavailable" in e) {
    return (
      <div className="mx-auto max-w-md space-y-5 py-8 text-center">
        <h1 className="page-title">{e.unavailable === "review" ? "This event is unavailable while it's being reviewed" : "This event is no longer listed"}</h1>
        <p>{e.unavailable === "review" ? "Check back later, or contact the organizer before making plans." : "It was removed from Fergie's events."}</p>
        <Link href="/events" className="btn btn-primary">See other events</Link>
      </div>
    );
  }
  const comments = await serverApi<Comment[]>(`/events/${e.id}/comments`).catch(() => null);
  // "created" isn't a change worth listing on its own.
  const changes = (e.history ?? []).filter((h) => h.what !== "created").reverse();
  const ended = hasEnded(e);
  // Nobody should be sent to sign up for something that's off or over.
  const off = ended || e.event_status === "cancelled" || e.event_status === "postponed";
  const series = repeats(e);
  const business = e.organizer?.kind === "business" ? `/businesses/${e.organizer.id}` : null;

  return (
    <article className="roomy space-y-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(e)).replace(/</g, "\\u003c") }} />
      <BackLink href="/events">All events</BackLink>
      <header className="space-y-3 border-b border-line pb-6">
        <div className="flex flex-wrap gap-2">
          {STATUS[e.event_status] && <span className={`tag ${e.event_status === "cancelled" ? "tag-red" : "tag-yellow"}`}>{STATUS[e.event_status]}</span>}
          {ended && <span className="tag tag-plain">This date has passed</span>}
          {e.type && <span className="tag tag-plain">{e.type.replace(/_/g, " ")}</span>}
        </div>
        {/* The flyer button sits beside the title, and drops under it where there isn't room. */}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="page-title min-w-0 flex-1 basis-64 break-words">{e.title}</h1>
          {/* Nothing to pin up once a date has passed. */}
          {!ended && <Link href={`/events/${e.id}/flyer`} className="btn btn-secondary">Print a flyer</Link>}
        </div>
      </header>

      {e.event_status === "cancelled" && <p className="rounded-lg bg-red-wash px-4 py-3 text-sm font-medium text-red-ink">This event is cancelled.</p>}
      {e.event_status === "postponed" && <p className="rounded-lg bg-yellow-wash px-4 py-3 text-sm font-medium text-yellow-ink">This event is postponed. Check with the organizer before making plans.</p>}
      <EventFacts event={e} ended={ended}
        organizer={e.organizer?.name ? (business ? <Link href={business} className="link">{e.organizer.name}</Link> : e.organizer.name) : null} />
      <EventOffers features={e.features} />

      {!!e.performers?.length && (
        <section aria-labelledby="performing" className="space-y-2">
          <h2 id="performing" className="section-title">Performing</h2>
          <ul className="flex flex-wrap gap-2">
            {e.performers.map((p) => {
              const href = refHref(p);
              return (
                <li key={`${p.kind}:${p.id}`} className="card !px-4 !py-3 text-base font-medium">
                  {href ? <Link href={href} className="link">{p.name}</Link> : p.name}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!off && (e.rsvp_url || e.online_url) && (
        <div className="flex flex-wrap items-center gap-2">
          {e.rsvp_url && <a href={e.rsvp_url} rel="noopener" className="btn btn-primary"><Icon name="calendar" />RSVP with the organizer</a>}
          {e.online_url && <a href={e.online_url} rel="noopener" className="btn btn-secondary"><Icon name="globe" />Join online</a>}
        </div>
      )}

      {e.registration_status && <EventRegister key={`register-${e.id}`} id={e.id} status={e.registration_status} isFree={!!e.is_free} />}

      <EventRsvp id={e.id} counts={e.rsvps ?? { going: 0, interested: 0 }} open={!off} ended={ended} organizerRsvp={!!e.rsvp_url}
        registration={!!e.registration_status} />

      {e.description && (
        <section className="space-y-2">
          <h2 className="section-title">About this event</h2>
          <p className="max-w-3xl whitespace-pre-line text-lg leading-relaxed">{e.description}</p>
        </section>
      )}

      {(series || e.age_range || e.capacity || e.previous_starts?.length) ? (
        <dl className="card divide-y divide-line !py-2">
          {!!e.previous_starts?.length && <Row label="Was">{e.previous_starts.map(when).join(", then ")}</Row>}
          {series && <Row label="Repeats">{series.rule}{series.skips && <span className="meta block">{series.skips}</span>}</Row>}
          {e.age_range && <Row label="Ages">{e.age_range}</Row>}
          {!!e.capacity && <Row label={e.registration ? "Spots" : "Capacity"}>{e.capacity.toLocaleString("en-CA")}</Row>}
        </dl>
      ) : null}

      <ShareButton
        title={`${STATUS[e.event_status] ? `${STATUS[e.event_status]}: ` : ""}${e.title}, ${longWhen(e.starts)}`} />

      <ReportEvent key={`report-${e.id}`} id={e.id} />

      <EventManage id={e.id} organizer={e.organizer} status={e.event_status} repeats={!!e.recurrence} registration={!!e.registration} />

      {e.history?.some((h) => h.what === "created" && h.source === "resident") && (
        <p className="meta">This listing came from a resident&apos;s suggestion, and an admin checked it before publishing.</p>
      )}

      {changes.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-ink">Changes to this listing</h2>
          <ul className="space-y-1">
            {changes.map((h, i) => (
              <li key={i} className="meta">
                {dateTime(h.at)}: <span className="capitalize">{h.what}</span> by {h.source === "admin" ? "an admin" : "the organizer"}
                {h.what === "edited" && h.changed.length ? ` (${h.changed.map((c) => FIELD_NAMES[c] ?? c).join(", ").toLowerCase()})` : ""}
                {h.earlier.title ? `. Title was "${h.earlier.title}"` : ""}{h.earlier.location_text ? `. Place was ${h.earlier.location_text}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      <EventComments key={e.id} id={e.id} initial={comments} organizer={e.organizer} />
    </article>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="text-base text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-base font-medium text-ink">{children}</dd>
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Poster, PosterFact, type Look } from "@/components/Poster";
import { serverApiIfFound } from "@/lib/api";
import { printDay } from "@/lib/eventRange";
import { FEATURES, hasEnded, placeName, repeats, sameDay, timeOnly, type Ev, type Unavailable } from "@/lib/events";
import { clip } from "@/lib/site";

export const metadata: Metadata = { title: "Event flyer" };

const day = (iso: string, long = true) => printDay(iso.slice(0, 10), { weekday: long ? "long" : "short", month: long ? "long" : "short", day: "numeric" });

function cost(e: Ev): string {
  if (e.is_free) return "Free";
  if (!e.tickets?.length) return "Price not listed";
  return e.tickets.map((t) => `${t.name} ${t.price === 0 ? "free" : `$${t.price}`}${t.availability === "sold_out" ? " (sold out)" : ""}`).join(", ");
}

/** A printable flyer for one event. A repeating event shows its next date. */
export default async function EventFlyer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = await serverApiIfFound<Ev | Unavailable>(`/events/${encodeURIComponent(id)}`);
  // A hidden event has no flyer, so nobody prints something that's been taken down.
  if (!e || "unavailable" in e) notFound();

  const ended = hasEnded(e);
  const warning = e.event_status === "cancelled" ? { text: "Cancelled", tone: "red" as const }
    : e.event_status === "postponed" ? { text: "Postponed: check before you go", tone: "yellow" as const }
    : ended ? { text: "This date has passed", tone: "plain" as const }
    : e.event_status === "rescheduled" ? { text: "New date", tone: "yellow" as const } : null;
  const off = ended || e.event_status === "cancelled" || e.event_status === "postponed";
  const look: Look = { icon: "calendar", band: e.event_status === "cancelled" ? "bg-red-wash text-red-ink" : e.event_status === "postponed" ? "bg-yellow-wash text-yellow-ink"
    : ended ? "bg-bone text-ink" : "bg-blue-wash text-blue-ink" };

  const oneDay = !e.ends || sameDay(e.starts, e.ends);
  const series = repeats(e);
  const place = placeName(e);
  const street = e.attendance_mode !== "online" && !e.location_text && e.venue?.street && e.venue.street !== e.venue.name ? e.venue.street : null;
  const offers = (e.features ?? []).map((f) => FEATURES[f] ?? f);
  const description = e.description ? clip(e.description, 700) : "";
  // The details take room of their own, so a flyer fills up sooner than a board post.
  const full = description.length + offers.join(", ").length > 260 || !!series || !!warning;
  const short = description.length + offers.join(", ").length <= 220;

  // No strips for something that's off or over: there'd be nothing to take away.
  return (
    <Poster back={{ href: `/events/${e.id}`, label: "Back to the event" }} look={look} headline={e.type ? e.type.replace(/_/g, " ") : "Event"}
      kicker="Fergie events" warning={warning} title={e.title} tight={full || offers.length > 0} path={`/events/${e.id}`} scan="Scan for the latest details"
      tearOff={!off && short ? { note: `${day(e.starts, false)}, ${timeOnly(e.starts)}` } : null}>
      <dl className="mx-auto grid max-w-lg gap-3 text-left print:max-w-none print:grid-cols-2 print:gap-x-6 print:gap-y-2">
        <PosterFact icon="calendar" label={e.event_status === "cancelled" || e.event_status === "postponed" ? "Listed date" : "When"}>
          <span className={e.event_status === "cancelled" || e.event_status === "postponed" ? "line-through" : ""}>
            <strong>{oneDay ? day(e.starts) : `${day(e.starts, false)} to ${day(e.ends!, false)}`}</strong>
            <br />{timeOnly(e.starts)}{e.ends ? ` to ${timeOnly(e.ends)}` : ""}
          </span>
          {series && <span className="block text-sm">{series.rule}{series.skips ? `. ${series.skips}` : ""}</span>}
        </PosterFact>
        <PosterFact icon="pin" label="Where">
          <strong>{place ?? (e.attendance_mode === "online" ? "Online" : "Place not listed")}</strong>
          {street && <><br />{street}</>}
          {e.attendance_mode === "mixed" && <span className="block text-sm">In person or online</span>}
        </PosterFact>
        <PosterFact icon="ticket" label="Cost"><strong>{cost(e)}</strong>{e.age_range && <span className="block text-sm">Ages {e.age_range}</span>}</PosterFact>
        {e.organizer?.name && <PosterFact icon="people" label="Organized by"><strong>{e.organizer.name}</strong></PosterFact>}
      </dl>
      {description && <p className="mx-auto max-w-lg whitespace-pre-line break-words text-lg leading-relaxed text-ink print:max-w-none print:text-base print:leading-snug">{description}</p>}
      {offers.length > 0 && <p className="mx-auto max-w-lg text-sm text-ink print:max-w-none"><strong>What&apos;s offered, as listed by the organizer: </strong>{offers.join(", ")}</p>}
    </Poster>
  );
}

import Link from "next/link";

import { Icon } from "@/components/Icon";
import { addDays, townToday } from "@/lib/eventRange";
import { FEATURES, placeName, sameDay, timeOnly, type Ev } from "@/lib/events";

const dayName = (iso: string, long = true) => new Date(iso).toLocaleDateString("en-CA",
  { weekday: long ? "long" : "short", month: long ? "long" : "short", day: "numeric", timeZone: "America/Toronto" });
const yearOf = (iso: string) => iso.slice(0, 4);

/** One of the big blocks: an icon, a small label, and the answer in large type. */
function Fact({ icon, label, badge, wide, strong, children }: {
  icon: "calendar" | "pin" | "ticket" | "people"; label: string; badge?: string | null; wide?: boolean; strong?: boolean; children: React.ReactNode;
}) {
  return (
    <div className={`flex gap-3 rounded-xl border p-4 ${wide ? "sm:col-span-2" : ""} ${strong ? "border-blue-ink/25 bg-blue-wash" : "border-line bg-surface"}`}>
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${strong ? "bg-blue-ink text-white" : "bg-bone text-ink"}`}>
        <Icon name={icon} size={17} />
      </span>
      <div className="min-w-0">
        <dt className="flex items-center gap-2 text-sm font-medium text-muted">
          {label}
          {badge && <span className="tag bg-ink text-white">{badge}</span>}
        </dt>
        <dd className="break-words text-ink">{children}</dd>
      </div>
    </div>
  );
}

const big = "font-serif text-xl leading-snug tracking-tight";
// Same words as the business pages' access facts. An unknown venue shows nothing rather than a guess.
const ACCESS: Record<string, string> = { yes: "Step-free access", limited: "Partly step-free", no: "Not step-free" };

/** When, where, cost and who: what someone needs to decide whether to go. */
export function EventFacts({ event: e, ended, organizer }: { event: Ev; ended: boolean; organizer: React.ReactNode }) {
  const today = townToday();
  const startDay = e.starts.slice(0, 10);
  const soon = ended ? null : startDay === today ? "Today" : startDay === addDays(today, 1) ? "Tomorrow" : null;
  const notOn = e.event_status === "cancelled" || e.event_status === "postponed";
  const oneDay = !e.ends || sameDay(e.starts, e.ends);
  const online = e.attendance_mode === "online";
  const place = placeName(e);
  // The venue's own details, when the event is linked to one and isn't online only.
  const venue = !online && e.venue?.name ? e.venue : null;
  const venuePage = venue?.kind === "business" ? `/businesses/${venue.id}` : null;
  // A typed place can differ from the venue's name. A street that only repeats the name adds nothing.
  const street = venue?.street && !e.location_text && venue.street !== venue.name ? venue.street : null;
  // Only when the event is at the venue itself: a typed place may be somewhere else.
  const access = venue && !e.location_text ? ACCESS[venue.access ?? ""] : undefined;

  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      <Fact icon="calendar" label={notOn ? "Listed date" : "When"} badge={notOn ? null : soon} wide strong={!notOn && !ended}>
        <span className={`block ${notOn ? "line-through decoration-2" : ""}`}>
          {oneDay ? (
            <>
              <span className={`block ${big} sm:text-2xl`}>{dayName(e.starts)}, {yearOf(e.starts)}</span>
              <span className="block text-base font-semibold">{timeOnly(e.starts)}{e.ends ? ` to ${timeOnly(e.ends)}` : ""}</span>
            </>
          ) : (
            <>
              <span className={`block ${big} sm:text-2xl`}>{dayName(e.starts, false)} to {dayName(e.ends!, false)}, {yearOf(e.ends!)}</span>
              <span className="block text-base font-semibold">Starts {timeOnly(e.starts)}, ends {timeOnly(e.ends!)} on the last day</span>
            </>
          )}
        </span>
      </Fact>
      <Fact icon="pin" label="Where">
        <span className={big}>
          {venuePage && !e.location_text ? <Link href={venuePage} className="underline decoration-edge underline-offset-4 hover:decoration-ink">{place}</Link> : place ?? (online ? "Online" : "Place not listed")}
        </span>
        {street && <span className="block text-base text-muted">{street}</span>}
        {access && <span className="mt-1 block text-base">{access} <span className="text-muted">· from the venue&apos;s listing</span></span>}
        {venuePage && !!e.location_text && <span className="block text-base"><Link href={venuePage} className="link">{venue!.name}</Link></span>}
        {e.attendance_mode === "mixed" && <span className="block text-base">In person or online</span>}
      </Fact>
      <Fact icon="ticket" label="Cost">
        {e.is_free ? <span className={`${big} text-green-ink`}>Free</span>
          : e.tickets?.length ? (
            <ul>{e.tickets.map((t) => (
              <li key={t.name} className="text-base">
                <span className="text-lg font-semibold">{t.price === 0 ? "Free" : `$${t.price}`}</span> {t.name}{t.availability === "sold_out" ? " (sold out)" : ""}
              </li>
            ))}</ul>
          ) : <span className="text-base">Price not listed</span>}
      </Fact>
      {organizer && <Fact icon="people" label="Organizer" wide><span className="text-lg font-semibold">{organizer}</span></Fact>}
    </dl>
  );
}

/** What the event offers, as the organizer listed it. Nothing shows when nothing was listed. */
export function EventOffers({ features }: { features?: string[] }) {
  const listed = (features ?? []).filter((f) => FEATURES[f]);
  if (!listed.length) return null;
  return (
    <section aria-labelledby="offers" className="space-y-2">
      <h2 id="offers" className="section-title">What&apos;s offered</h2>
      <ul className="flex flex-wrap gap-2">{listed.map((f) => <li key={f} className="tag tag-plain !text-sm text-ink">{FEATURES[f]}</li>)}</ul>
      <p className="meta">Listed by the organizer. Check with them if you need to be sure.</p>
    </section>
  );
}

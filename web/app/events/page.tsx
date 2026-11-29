import type { Metadata } from "next";
import Link from "next/link";

import { EventTools } from "@/components/EventTools";
import { MonthCalendar, monthGrid, shiftMonth, WeekCalendar, type CalendarItem } from "@/components/MonthCalendar";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { serverApi } from "@/lib/api";
import { addDays, listings, matches, printDay, rangeFor, startsAt, TIME_HINT, TIMES, townToday, WHEN, type Listing, type TimeOfDay, type When } from "@/lib/eventRange";
import { placeName, repeats, STATUS, timeOnly, type Ev } from "@/lib/events";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Events", description: "What's on in Fergie, and who's making it happen.", path: "/events" });

type Search = { when?: string; from?: string; to?: string; time?: string; free?: string; page?: string; month?: string; cal?: string; q?: string };
const PER_PAGE = 10;

const times = (l: Listing) => `${timeOnly(l.starts)}${l.ends && l.ends.slice(0, 10) === l.starts.slice(0, 10) ? ` to ${timeOnly(l.ends)}` : ""}`;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** One compact line per event. The whole row opens it. */
function Row({ l, today, bounded }: { l: Listing; today: string; bounded: boolean }) {
  const e = l.event;
  const thisWeek = l.day <= addDays(today, 6);
  const series = repeats(e);
  const place = placeName(e);
  const off = e.event_status === "cancelled" || e.event_status === "postponed";
  return (
    <li className="card-hover flex gap-3 p-3 sm:gap-4 sm:px-4">
      <div aria-hidden="true" className={`flex w-14 shrink-0 flex-col items-center justify-center rounded-lg py-1.5 ${thisWeek ? "bg-blue-wash text-blue-ink" : "bg-bone text-muted"}`}>
        <span className="text-xs">{printDay(l.day, { weekday: "short" })}</span>
        <span className="font-serif text-2xl leading-none text-ink">{Number(l.day.slice(8))}</span>
        <span className="text-xs">{printDay(l.day, { month: "short" })}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="text-base font-medium text-ink"><Link href={`/events/${e.id}`} className="card-link">{e.title}</Link></h3>
        <p className="text-sm">
          <span className="sr-only">{printDay(l.day, { weekday: "long", month: "long", day: "numeric" })}, </span>
          {times(l)}{place ? <span className="text-muted"> · {place}</span> : e.attendance_mode === "online" ? <span className="text-muted"> · Online</span> : null}
        </p>
        <p className="flex flex-wrap items-center gap-1.5">
          {thisWeek && <span className="tag tag-blue">{l.day === today ? "Today" : "This week"}</span>}
          {STATUS[e.event_status] && <span className={`tag ${e.event_status === "cancelled" ? "tag-red" : "tag-yellow"}`}>{STATUS[e.event_status]}</span>}
          {e.is_free && <span className="tag tag-green">Free</span>}
          {/* How to get in: register here on Fergie, or with the organizer's own RSVP. Not shown once it's off. */}
          {!off && (e.registration
            ? <span className="tag tag-plain">Registration required · on Fergie</span>
            : e.rsvp_url && <span className="tag tag-plain">RSVP with organizer</span>)}
          {!!e.rsvps?.going && <span className="meta">{e.rsvps.going} going</span>}
          {series && <span className="meta">{series.rule}{bounded && l.more ? ` · ${l.more} more ${l.more === 1 ? "date" : "dates"} in this range` : ""}</span>}
        </p>
      </div>
    </li>
  );
}

export default async function Events({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const today = townToday();
  const thisMonth = today.slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, 12);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") && sp.month! >= thisMonth && sp.month! <= lastMonth ? sp.month! : thisMonth;
  // The calendar shows this week until it's opened to a month. A link to a month opens it.
  const open = sp.cal === "month" || !!sp.month;
  const span = open ? monthGrid(month) : { first: today, last: addDays(today, 6) };
  const q = (sp.q ?? "").trim().slice(0, 80);
  const [events, calendar, everything, town] = await Promise.all([
    serverApi<Ev[]>("/events"),
    // The list still works if the calendar can't be loaded.
    serverApi<CalendarItem[]>(`/events/calendar?from=${span.first}&to=${span.last}`).catch(() => null),
    // The calendar shows past days too, so a search has to know about events that are over.
    q ? serverApi<Ev[]>("/events?include_past=true") : null,
    // The yearly calendar is extra: the page still works without it.
    serverApi<{ annual_events?: { name: string; month: number }[] }>("/town").catch(() => null),
  ]);
  const matchedIds = everything && new Set(everything.filter((e) => matches(e, q)).map((e) => e.id));
  const when: When = sp.when && sp.when in WHEN ? (sp.when as When) : "all";
  const time: TimeOfDay = sp.time && sp.time in TIMES ? (sp.time as TimeOfDay) : "any";
  const free = sp.free === "1";
  const range = rangeFor(when, today, sp.from, sp.to);
  const searched = q ? events.filter((e) => matches(e, q)) : events;
  const found = listings(free ? searched.filter((e) => e.is_free) : searched, range, time);
  const lastPage = Math.max(1, Math.ceil(found.length / PER_PAGE));
  const page = Math.min(lastPage, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const shown = found.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const filtered = when !== "all" || time !== "any" || free;

  /** The address for a change of filter. Changing a filter starts again at page 1. */
  const link = (patch: Search) => {
    const base: Search = { q: q || undefined, cal: open ? "month" : undefined, month: month === thisMonth ? undefined : month, when: when === "all" ? undefined : when, time: time === "any" ? undefined : time, free: free ? "1" : undefined,
      from: when === "custom" ? sp.from : undefined, to: when === "custom" ? sp.to : undefined };
    const next = new URLSearchParams(Object.entries({ ...base, ...patch }).filter(([, v]) => v) as [string, string][]);
    return next.size ? `/events?${next}` : "/events";
  };
  const chip = (on: boolean) => `chip ${on ? "chip-on" : ""}`;
  const heading = when === "custom"
    ? range.to === range.from ? printDay(range.from, { weekday: "long", month: "long", day: "numeric" }) : `${printDay(range.from)}${range.to ? ` to ${printDay(range.to)}` : " onwards"}`
    : WHEN[when];
  const onCalendar = calendar && calendar.filter((i) => (!free || i.is_free) && startsAt(i.starts, time) && (!matchedIds || matchedIds.has(i.id)));
  const chosenDay = when === "custom" && range.from === range.to ? range.from : null;
  const dayHref = (d: string) => `${link({ when: "custom", from: d, to: d })}#listing`;
  const weekHref = `${link({ when: "week", from: undefined, to: undefined })}#listing`;

  return (
    <div className="space-y-6">
      <PageHeader title="Events" action={<div className="flex flex-wrap items-center gap-2"><EventTools /></div>} />

      {/* A plain form: it works without JavaScript, and the address of a search can be shared. */}
      <form key={q} role="search" action="/events#listing" className="space-y-1.5">
        {when !== "all" && <input type="hidden" name="when" value={when} />}
        {when === "custom" && <input type="hidden" name="from" value={range.from} />}
        {when === "custom" && range.to && <input type="hidden" name="to" value={range.to} />}
        {time !== "any" && <input type="hidden" name="time" value={time} />}
        {free && <input type="hidden" name="free" value="1" />}
        {open && <input type="hidden" name="cal" value="month" />}
        {month !== thisMonth && <input type="hidden" name="month" value={month} />}
        <label htmlFor="q" className="label">Search events</label>
        <div className="flex gap-2">
          <input id="q" name="q" type="search" defaultValue={q} maxLength={80} placeholder="Try skate, library or music" className="field min-w-0 flex-1" />
          <button className="btn btn-primary">Search</button>
        </div>
        {q && (
          <p className="text-sm">
            Showing upcoming events that match &ldquo;<span className="break-words font-medium text-ink">{q}</span>&rdquo;.{" "}
            <Link scroll={false} href={link({ q: undefined })} className="link">Clear search</Link>
          </p>
        )}
      </form>

      {/* The calendar follows the "free only" and time-of-day choices, like the list. */}
      {open ? (
        <MonthCalendar month={month} today={today} items={onCalendar} chosen={chosenDay} firstMonth={thisMonth} lastMonth={lastMonth}
          monthHref={(m) => link({ month: m === thisMonth ? undefined : m })} dayHref={dayHref} weekHref={weekHref}
          closeHref={link({ cal: undefined, month: undefined })} />
      ) : !q && (
        <WeekCalendar today={today} items={onCalendar} chosen={chosenDay} dayHref={dayHref} weekHref={weekHref}
          openHref={link({ cal: "month" })} />
      )}

      <section aria-label="Filter events" className="space-y-3">
        <div className="-mx-4 flex max-w-[calc(100%+2rem)] gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:mx-0 sm:max-w-full sm:flex-wrap sm:px-0" role="group" aria-label="Date range">
          {(Object.keys(WHEN) as When[]).map((w) => (
            <Link key={w} scroll={false} href={link({ when: w === "all" ? undefined : w, from: w === "custom" ? range.from : undefined, to: w === "custom" ? range.to ?? addDays(range.from, 13) : undefined })}
              aria-current={when === w ? "true" : undefined} className={chip(when === w)}>{WHEN[w]}</Link>
          ))}
        </div>
        {when === "custom" && (
          // A plain form, so choosing dates works without JavaScript and the result can be shared.
          <form key={`${range.from}-${range.to}`} action="/events" className="drop flex flex-wrap items-end gap-3 rounded-xl border border-line bg-surface p-3">
            <input type="hidden" name="when" value="custom" />
            {time !== "any" && <input type="hidden" name="time" value={time} />}
            {free && <input type="hidden" name="free" value="1" />}
            {open && <input type="hidden" name="cal" value="month" />}
            {month !== thisMonth && <input type="hidden" name="month" value={month} />}
            <div><label htmlFor="from" className="label">From</label>
              <input id="from" name="from" type="date" min={today} defaultValue={range.from} required className="field !w-auto" /></div>
            <div><label htmlFor="to" className="label">To</label>
              <input id="to" name="to" type="date" min={today} defaultValue={range.to ?? ""} className="field !w-auto" /></div>
            <button className="btn btn-primary">Show these dates</button>
          </form>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="-mx-4 flex max-w-[calc(100%+2rem)] gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:mx-0 sm:max-w-full sm:flex-wrap sm:px-0" role="group" aria-label="Time of day">
            {(Object.keys(TIMES) as TimeOfDay[]).map((t) => (
              <Link key={t} scroll={false} href={link({ time: t === "any" ? undefined : t })} aria-current={time === t ? "true" : undefined}
                title={TIME_HINT[t] || undefined} className={chip(time === t)}>{TIMES[t]}</Link>
            ))}
          </div>
          <Link scroll={false} href={link({ free: free ? undefined : "1" })} aria-current={free ? "true" : undefined}
            className={free ? "chip border-green-ink bg-green-wash font-medium text-green-ink hover:bg-green-wash" : "chip"}>
            <span className={`size-1.5 rounded-full ${free ? "bg-green-ink" : "bg-edge"}`} />Free only
          </Link>
          {filtered && <Link scroll={false} href={link({ when: undefined, from: undefined, to: undefined, time: undefined, free: undefined })} className="link text-sm">Clear filters</Link>}
        </div>
        {time !== "any" && <p className="meta">{TIMES[time]}: {TIME_HINT[time]}.</p>}
      </section>

      <section id="listing" aria-labelledby="list-title" className="scroll-mt-36 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="list-title" className="section-title">{q && when === "all" ? "Search results" : heading}</h2>
          <p className="text-sm text-muted" role="status">{found.length} {found.length === 1 ? "event" : "events"}</p>
        </div>
        {shown.length ? (
          <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {shown.map((l) => <Row key={l.event.id} l={l} today={today} bounded={!!range.to} />)}
          </ol>
        ) : (
          <p className="empty">
            {q ? <>No upcoming events match &ldquo;{q}&rdquo;{filtered ? " with these filters" : ""}. Try a shorter word{filtered ? " or clear the filters" : ""}. </> : "Nothing is listed for this choice. "}
            <Link href="/events" className="link">See all upcoming events</Link>.
            {q && <> Know of one that&apos;s missing? <Link href="/events/new?suggest=1" className="link">Suggest an event</Link>.</>}
          </p>
        )}
        <Pagination label="Pages of events" page={page} last={lastPage} href={(n) => link({ page: String(n) })} />
        <p className="meta">Listed by date, then start time, then name. Nobody can pay to be listed higher.</p>
        {when === "all" && <p className="meta">Repeating events appear once, at their next date. Dates are listed up to about a year ahead.</p>}
      </section>

      {!!town?.annual_events?.length && (
        <section aria-labelledby="yearly-title" className="space-y-3">
          <h2 id="yearly-title" className="section-title">Every year in Fergie</h2>
          <p className="text-sm">The town&apos;s regular events, by month. Each year&apos;s dates are set nearer the time.</p>
          <ol className="grid gap-x-6 sm:grid-cols-2">
            {[...town.annual_events].sort((a, b) => a.month - b.month).map((a) => {
              const listed = events.find((e) => e.title.trim().toLowerCase() === a.name.trim().toLowerCase());
              return (
                <li key={a.name} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 border-b border-line py-2.5 text-sm">
                  <span className="text-muted">{MONTHS[a.month - 1]}</span>
                  <span className="min-w-0">
                    {listed ? <Link href={`/events/${listed.id}`} className="link font-medium">{a.name}</Link> : <span className="font-medium text-ink">{a.name}</span>}
                    {listed && <span className="meta block">Next on {printDay(listed.starts.slice(0, 10), { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}

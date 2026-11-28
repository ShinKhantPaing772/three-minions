import type { Metadata } from "next";

import { BackLink } from "@/components/BackLink";
import type { CalendarItem } from "@/components/MonthCalendar";
import { PrintButton } from "@/components/PrintButton";
import { serverApi } from "@/lib/api";
import { addDays, printDay, townToday } from "@/lib/eventRange";
import { placeName, STATUS, timeOnly, type Ev } from "@/lib/events";
import { qrSvg } from "@/lib/qr";
import { pageMeta, SITE_URL } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "This week's events to print", description: "This week in Fergie on paper, for a noticeboard or a neighbour.", path: "/events/week-sheet" });

function cost(e: Ev): string {
  if (e.is_free) return "Free";
  if (!e.tickets?.length) return "Price not listed";
  return e.tickets.map((t) => `${t.name} ${t.price === 0 ? "free" : `$${t.price}`}`).join(", ");
}

/** This week on paper, for a noticeboard or someone who isn't online (Corkboard bounty). */
export default async function WeekSheet() {
  const today = townToday();
  const days = Array.from({ length: 7 }, (_, n) => addDays(today, n));
  const [calendar, events, qr] = await Promise.all([
    serverApi<CalendarItem[]>(`/events/calendar?from=${today}&to=${days[6]}`),
    serverApi<Ev[]>("/events?include_past=true"),
    qrSvg("/events"),
  ]);
  const byId = new Map(events.map((e) => [e.id, e]));
  const short = (d: string) => printDay(d, { month: "long", day: "numeric" });

  return (
    <div className="week-sheet mx-auto max-w-2xl space-y-5 print:max-w-none print:space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <BackLink href="/events">All events</BackLink>
        <PrintButton />
      </div>
      <div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-3 print:pb-1.5">
        <div>
          <h1 className="page-title">This week in Fergie</h1>
          <p className="text-lg">{short(today)} to {short(days[6])}</p>
        </div>
        <div className="w-24 shrink-0 text-center print:w-20">
          <div dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="text-xs">Scan for updates</p>
        </div>
      </div>
      <ol className="space-y-4 print:space-y-1.5">
        {days.map((day) => {
          // What has already finished is left off: the sheet is for going to things.
          const list = calendar.filter((i) => i.day === day && !i.ended);
          return (
            <li key={day} className="break-inside-avoid">
              <h2 className="border-b border-edge pb-1 font-serif text-xl text-ink print:pb-0 print:text-base">{printDay(day, { weekday: "long", month: "long", day: "numeric" })}</h2>
              {list.length ? (
                <ul>
                  {list.map((i) => {
                    const e = byId.get(i.id);
                    const off = i.event_status === "cancelled" || i.event_status === "postponed";
                    return (
                      <li key={`${i.id}-${i.starts}`} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 py-1 text-sm print:py-0 print:text-xs">
                        <span className="text-ink">{i.starts.slice(0, 10) < day ? "Continues" : timeOnly(i.starts)}</span>
                        <span className="min-w-0 break-words">
                          {STATUS[i.event_status] && <strong className="uppercase">{STATUS[i.event_status]}: </strong>}
                          <strong className={`text-ink ${off ? "line-through" : ""}`}>{i.title}</strong>
                          {e && <span className="block print:ml-2 print:inline">{[placeName(e) ?? (e.attendance_mode === "online" ? "Online" : "Place not listed"), off ? null : cost(e)].filter(Boolean).join(" · ")}</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="py-1 text-sm print:py-0 print:text-xs">Nothing {day === today ? "else " : ""}listed.</p>}
            </li>
          );
        })}
      </ol>
      <p className="border-t border-edge pt-2 text-xs">
        Printed {short(today)}. Plans can change, so check with the organizer or at {SITE_URL.replace(/^https?:\/\//, "")}/events.
        In date and time order. Nobody can pay to be listed higher.
      </p>
    </div>
  );
}

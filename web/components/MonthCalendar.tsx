import Link from "next/link";

import { Icon } from "@/components/Icon";
import { addDays, printDay } from "@/lib/eventRange";
import { timeOnly } from "@/lib/events";

export type CalendarItem = { id: string; title: string; day: string; starts: string; event_status: string; is_free: boolean };

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHOWN = 2;

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};

/** The whole weeks that cover a month, Sunday first. */
export function monthGrid(month: string): { first: string; last: string; days: string[] } {
  const start = `${month}-01`;
  const end = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const first = addDays(start, -weekdayOf(start));
  const last = addDays(end, 6 - weekdayOf(end));
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  return { first, last, days };
}

/**
 * A month at a glance. The next seven days are tinted, past days are greyed, and choosing a
 * day that hasn't passed lists its events below.
 */
export function MonthCalendar({ month, today, items, chosen, firstMonth, lastMonth, monthHref, dayHref, weekHref }: {
  month: string; today: string; items: CalendarItem[] | null; chosen: string | null; firstMonth: string; lastMonth: string;
  monthHref: (m: string) => string; dayHref: (d: string) => string; weekHref: string;
}) {
  const { days } = monthGrid(month);
  const weekEnd = addDays(today, 6);
  const on = (day: string) => (items ?? []).filter((i) => i.day === day);
  const name = printDay(`${month}-01`, { month: "long", year: "numeric" });
  const arrow = (to: string, off: boolean, label: string, flip: boolean) => off
    ? <span aria-hidden="true" className="chip !min-w-11 justify-center opacity-40"><span className={flip ? "rotate-180" : ""}><Icon name="arrow" size={14} /></span></span>
    : <Link scroll={false} href={monthHref(to)} aria-label={label} className="chip !min-w-11 justify-center"><span className={flip ? "rotate-180" : ""}><Icon name="arrow" size={14} /></span></Link>;

  return (
    <section aria-labelledby="calendar-title" className="rounded-xl border border-line bg-surface p-2 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 pb-3">
        <div className="flex items-center gap-2">
          {arrow(shiftMonth(month, -1), month <= firstMonth, "Previous month", true)}
          <h2 id="calendar-title" className="section-title min-w-[11ch] text-center">{name}</h2>
          {arrow(shiftMonth(month, 1), month >= lastMonth, "Next month", false)}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {month !== firstMonth && <Link scroll={false} href={monthHref(firstMonth)} className="link">This month</Link>}
          <Link href={weekHref} className="inline-flex items-center gap-2 rounded-md bg-blue-wash px-3 py-1.5 font-medium text-blue-ink">
            <span aria-hidden="true" className="size-2 rounded-sm bg-blue-ink" />This week: {printDay(today, { month: "short", day: "numeric" })} to {printDay(weekEnd, { month: "short", day: "numeric" })}
          </Link>
        </div>
      </div>
      {!items && <p role="alert" className="empty mb-3">The calendar didn&apos;t load. The list below still works.</p>}
      <div aria-hidden="true" className="grid grid-cols-7 gap-px px-px pb-1">
        {WEEKDAYS.map((d) => <span key={d} className="text-center text-xs font-medium text-muted">{d}</span>)}
      </div>
      <ol className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-line bg-line">
        {days.map((day) => {
          const list = on(day);
          const outside = !day.startsWith(month);
          const past = day < today;
          const thisWeek = day >= today && day <= weekEnd;
          const picked = chosen === day;
          const label = `${printDay(day, { weekday: "long", month: "long", day: "numeric" })}${day === today ? ", today" : ""}: ${list.length} ${list.length === 1 ? "event" : "events"}${past ? ", past" : ""}`;
          const body = (
            <>
              <span className={`flex size-6 items-center justify-center rounded-full text-sm tabular-nums md:self-start ${day === today ? "bg-ink font-semibold text-white" : outside || past ? "text-muted" : "font-medium text-ink"}`}>
                {Number(day.slice(8))}
              </span>
              {/* Phones have room for a count; wider screens show names. */}
              {list.length > 0 && <span className={`rounded-full px-1.5 text-xs md:hidden ${past ? "bg-line text-muted" : "bg-blue-ink text-white"}`}>{list.length}</span>}
              <span className="hidden w-full space-y-1 md:block">
                {list.slice(0, SHOWN).map((i) => (
                  <span key={`${i.id}-${i.starts}`} className={`block rounded px-1 py-0.5 text-xs leading-tight ${past ? "text-muted" : thisWeek ? "bg-surface text-ink" : "bg-bone text-ink"}`}>
                    <span className={`line-clamp-2 ${["cancelled", "postponed"].includes(i.event_status) ? "line-through" : ""}`}>
                      <span className="text-muted">{timeOnly(i.starts).replace(":00", "")} </span>{i.title}
                    </span>
                  </span>
                ))}
                {list.length > SHOWN && <span className={`block px-1 text-xs font-medium ${past ? "text-muted" : "text-blue-ink"}`}>+{list.length - SHOWN} more</span>}
              </span>
            </>
          );
          const look = `flex h-full min-h-14 w-full flex-col items-center gap-1 p-1 md:min-h-28 md:items-start md:p-1.5 ${thisWeek ? "bg-blue-wash" : outside || past ? "bg-canvas" : "bg-surface"} ${picked ? "ring-2 ring-inset ring-ink" : ""}`;
          return (
            <li key={day} className="min-w-0">
              {past ? <div className={look}><span className="sr-only">{label}</span><span aria-hidden="true" className="contents">{body}</span></div>
                : <Link href={dayHref(day)} aria-label={label} aria-current={picked ? "date" : undefined} className={`${look} transition-shadow hover:ring-2 hover:ring-inset hover:ring-edge`}>{body}</Link>}
            </li>
          );
        })}
      </ol>
      <p className="meta px-1 pt-2">Choose a day to list its events below. Blue is the next seven days. Greyed days have passed. Crossed-out events are cancelled or postponed.</p>
    </section>
  );
}

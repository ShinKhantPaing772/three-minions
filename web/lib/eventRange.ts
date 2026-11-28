import { placeName, type Ev } from "@/lib/events";

/** Calendar days are "YYYY-MM-DD" in Fergie. Event times carry Fergie's offset, so their first ten characters are the town's day. */
export function townToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const asUtc = (day: string) => new Date(`${day}T12:00:00Z`);
export const addDays = (day: string, n: number) => new Date(asUtc(day).getTime() + n * 864e5).toISOString().slice(0, 10);
/** Prints a calendar day without letting a time zone move it. */
export const printDay = (day: string, options: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) =>
  asUtc(day).toLocaleDateString("en-CA", { ...options, timeZone: "UTC" });
export const isDay = (v: string | undefined): v is string =>
  !!v && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(asUtc(v).getTime()) && asUtc(v).toISOString().startsWith(v);

export const WHEN = { all: "All upcoming", week: "Next 7 days", weekend: "This weekend", month: "Next 30 days", custom: "Choose dates" } as const;
export type When = keyof typeof WHEN;
export const TIMES = { any: "Any time", morning: "Morning", afternoon: "Afternoon", evening: "Evening" } as const;
export type TimeOfDay = keyof typeof TIMES;
export const TIME_HINT: Record<TimeOfDay, string> = { any: "", morning: "starts before noon", afternoon: "starts noon to 5 p.m.", evening: "starts 5 p.m. or later" };

export type Range = { from: string; to: string | null };

/** The days a choice covers, counting today. `to: null` means no end. */
export function rangeFor(when: When, today: string, from?: string, to?: string): Range {
  if (when === "week") return { from: today, to: addDays(today, 6) };
  if (when === "month") return { from: today, to: addDays(today, 29) };
  if (when === "weekend") {
    const weekday = asUtc(today).getUTCDay(); // 0 is Sunday
    if (weekday === 0) return { from: today, to: today };
    const saturday = addDays(today, 6 - weekday);
    return { from: saturday, to: addDays(saturday, 1) };
  }
  if (when === "custom") {
    let start = isDay(from) && from > today ? from : today;
    let end = isDay(to) ? to : null;
    // Dates entered backwards are swapped rather than showing nothing.
    if (isDay(from) && end && end < from) { start = end > today ? end : today; end = from; }
    return { from: start, to: end };
  }
  return { from: today, to: null };
}

/** Whether something starting at this time belongs to a time of day. */
export const startsAt = (iso: string, time: TimeOfDay) => {
  const hour = Number(iso.slice(11, 13));
  return time === "any" || (time === "morning" ? hour < 12 : time === "afternoon" ? hour >= 12 && hour < 17 : hour >= 17);
};

export type Listing = { event: Ev; starts: string; ends?: string | null; day: string; more: number };

/**
 * One row per event: its first date inside the range, plus how many more it has there.
 * An event that runs over several days counts on every day it covers.
 */
export function listings(events: Ev[], range: Range, time: TimeOfDay = "any"): Listing[] {
  return events.flatMap((event) => {
    const dates = (event.dates?.length ? event.dates : [{ starts: event.starts, ends: event.ends }])
      .filter((d) => (d.ends || d.starts).slice(0, 10) >= range.from && (!range.to || d.starts.slice(0, 10) <= range.to) && startsAt(d.starts, time));
    if (!dates.length) return [];
    const first = dates[0];
    const startDay = first.starts.slice(0, 10);
    // Something already under way is shown on the first day you asked about.
    return [{ event, starts: first.starts, ends: first.ends, day: startDay < range.from ? range.from : startDay, more: dates.length - 1 }];
    // The same rule for everyone: date, then start time, then name.
  }).sort((a, b) => a.day.localeCompare(b.day) || a.starts.localeCompare(b.starts) || a.event.title.localeCompare(b.event.title));
}

/** Lower case, without accents or apostrophes, so "seniors coffee" finds "Seniors' Coffee". */
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f'\u2019]/g, "").toLowerCase();

/** Whether every word typed appears somewhere in what the event's page says about it. */
export function matches(event: Ev, query: string): boolean {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const said = plain([event.title, event.description, event.type, placeName(event), event.venue?.street,
    event.organizer?.name, event.attendance_mode === "online" ? "online" : "", event.is_free ? "free" : ""].filter(Boolean).join(" "));
  return words.every((w) => said.includes(w));
}

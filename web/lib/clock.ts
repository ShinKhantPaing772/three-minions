/** Opening times in everyday words. Everything is the town's own clock time, so nothing is converted between zones. */

/** "07:00" as "7 a.m.", "13:30" as "1:30 p.m.", and noon and midnight by name. */
export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (m === 0 && h % 12 === 0) return h === 12 ? "noon" : "midnight";
  // The space doesn't break, so "4 p.m." never splits over two lines.
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}\u00a0${h % 24 < 12 ? "a.m." : "p.m."}`;
}

export const clockRanges = (ranges: string[][]) => ranges.map(([from, to]) => `${clock(from)}–${clock(to)}`).join(", ");
/** Each range as its own piece, so a page can keep one range on one line and let only the gaps between ranges wrap. */
export const clockRangeList = (ranges: string[][]) => ranges.map(([from, to]) => `${clock(from)}–${clock(to)}`);

const noonOf = (day: string) => new Date(`${day}T12:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((noonOf(to).getTime() - noonOf(from).getTime()) / 86_400_000);
const dayName = (day: string, options: Intl.DateTimeFormatOptions) => noonOf(day).toLocaleDateString("en-CA", { ...options, timeZone: "UTC" });

/** "today at 7 a.m.", "tomorrow at …", "Tuesday at …" within the week, and with the date further off. */
export function dayAndTime(local: string, today: string): string {
  const day = local.slice(0, 10), away = daysBetween(today, day);
  const when = away === 0 ? "today" : away === 1 ? "tomorrow" : away < 7 ? dayName(day, { weekday: "long" })
    : dayName(day, { weekday: "long", month: "long", day: "numeric", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
  return `${when} at ${clock(local.slice(11, 16))}`;
}

/** The headline for an open business: "Open until 4 p.m.", naming the day if it closes after today. */
export function openUntil(closes: string | null, today: string): string {
  if (!closes) return "Open now";
  const time = clock(closes.slice(11, 16));
  const away = daysBetween(today, closes.slice(0, 10));
  // Closing at or soon after midnight still reads as tonight.
  if (away === 0 || (away === 1 && closes.slice(11, 16) <= "05:00")) return `Open until ${time}`;
  return `Open until ${dayAndTime(closes, today).replace(" at ", ", ")}`;
}

export const daysAway = daysBetween;
export const longDay = (day: string) => dayName(day, { weekday: "long" });

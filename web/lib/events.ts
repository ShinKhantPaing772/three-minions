export type Ref = { kind: string; id: string; name?: string | null } | null;
export type Ev = {
  id: string; title: string; type?: string; starts: string; ends?: string | null; location_text?: string | null; description?: string | null;
  is_free?: boolean; tickets?: { name: string; price: number; currency: string; availability?: string }[] | null;
  event_status: string; previous_starts?: string[] | null; rsvp_url?: string | null; online_url?: string | null; attendance_mode?: string | null;
  age_range?: string | null; recurrence?: { freq: string; by_day?: string[]; by_month_week?: string; until?: string | null; except?: string[] } | null;
  venue: Ref; organizer: Ref;
};

export const STATUS: Record<string, string> = { cancelled: "Cancelled", postponed: "Postponed", rescheduled: "New date", moved_online: "Now online" };

/** Event times carry their own offset, so they're always shown in Fergie's time zone. */
export const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });
export const longWhen = (iso: string) => new Date(iso).toLocaleString("en-CA", { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });
export const timeOnly = (iso: string) => new Date(iso).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });
export const sameDay = (a: string, b: string) => a.slice(0, 10) === b.slice(0, 10);
export const hasEnded = (e: Ev) => Date.parse(e.ends || e.starts) < Date.now();

const DAYS: Record<string, string> = { Mo: "Monday", Tu: "Tuesday", We: "Wednesday", Th: "Thursday", Fr: "Friday", Sa: "Saturday", Su: "Sunday" };
const NTH: Record<string, string> = { "1": "first", "2": "second", "3": "third", "4": "fourth", last: "last" };
/** A plain calendar date, such as 2027-04-24, printed without moving it to another day. */
const plainDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

/** "Every Saturday until Apr 24, 2027", or null for one-off events and patterns we can't put into words. */
export function repeats(e: Ev): { rule: string; skips: string | null } | null {
  const r = e.recurrence;
  if (!r) return null;
  let rule: string | null = null;
  if (r.freq === "weekly" && r.by_day?.every((d) => DAYS[d])) rule = `Every ${r.by_day.map((d) => DAYS[d]).join(" and ")}`;
  if (r.freq === "monthly" && r.by_month_week) {
    const [n, d] = r.by_month_week.split("-");
    if (NTH[n] && DAYS[d]) rule = `Monthly on the ${NTH[n]} ${DAYS[d]}`;
  }
  if (!rule) return null;
  return { rule: r.until ? `${rule} until ${plainDate(r.until)}` : rule, skips: r.except?.length ? `Not on ${r.except.map(plainDate).join(", ")}` : null };
}

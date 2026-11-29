import type { RegistrationStatus } from "./tickets";

export type Ref = { kind: string; id: string; name?: string | null } | null;
/** `step_free` is what the venue's own record says: "yes", "limited" or "no". Missing means not known. */
export type Venue = (NonNullable<Ref> & { street?: string | null; step_free?: "yes" | "limited" | "no" | null }) | null;
export type Ev = {
  id: string; title: string; type?: string; starts: string; ends?: string | null; location_text?: string | null; description?: string | null;
  is_free?: boolean; tickets?: { name: string; price: number; currency: string; availability?: string }[] | null;
  event_status: string; previous_starts?: string[] | null; rsvp_url?: string | null; online_url?: string | null; attendance_mode?: string | null;
  age_range?: string | null; recurrence?: { freq: string; by_day?: string[]; by_month_week?: string; until?: string | null; except?: string[] } | null;
  capacity?: number | null; last_updated?: string | null; history?: Change[]; features?: string[];
  /** Upcoming dates. A repeating event has several; `starts` is the next one. */
  dates?: { starts: string; ends?: string | null }[];
  venue: Venue; organizer: Ref;
  /** On an event's own page: who's performing, where they have something public to show. */
  performers?: { kind: string; id: string; name: string }[];
  /** How many residents said they're going or interested. Totals only. */
  rsvps?: { going: number; interested: number };
  /** People register on Fergie and get a ticket for the door. */
  registration?: boolean | null; party_max?: number | null;
  /** On an event's own page, when it takes registrations. */
  registration_status?: RegistrationStatus | null;
};
export type Change = { at: string; what: string; source: string; changed: string[]; earlier: Record<string, string | null> };
/** What the API returns for a shared link to a hidden event: why it's gone, and nothing else. */
export type Unavailable = { id: string; unavailable: "review" | "removed" };
export type Organizer = { kind: string; id: string; name: string };
export type EventForm = { title: string; type: string; description: string; starts: string | null; ends: string | null;
  attendance_mode: string; location_text: string | null; online_url: string | null; organizer: { kind: string; id: string; name?: string | null };
  is_free: boolean; tickets: { name: string; price: number }[]; age_range: string | null; rsvp_url: string | null; capacity: number | null;
  features: string[]; registration: boolean; party_max: number;
  /** How a new event repeats. Only sent when an event is created; edits leave it out. */
  repeat?: Repeat | null };
/** Weekly on some days, or monthly on the nth or last weekday (by_month_week like "2-Tu" or "last-Su"). */
export type Repeat = { freq: "weekly" | "monthly"; by_day: string[]; by_month_week: string | null; until: string | null };
export type Comment = { id: string; parent_id: string | null; removed: boolean; author: string | null; text: string | null;
  created: string; edited: string | null; from_organizer: boolean; mine: boolean; helpful: number; not_helpful: number; my_reaction: "helpful" | "not_helpful" | null };
export const FIELD_NAMES: Record<string, string> = { title: "Title", type: "Type", description: "Description", starts: "Starts", ends: "Ends",
  location_text: "Place", attendance_mode: "How to attend", online_url: "Link to join", organizer: "Organizer", is_free: "Free",
  tickets: "Prices", age_range: "Ages", rsvp_url: "RSVP link", capacity: "Capacity", event_status: "Status", features: "What's offered",
  // The change list lowercases these, so a name in a label would read "fergie".
  registration: "Registration", party_max: "People per registration", recurrence: "Repeats" };

/** What an event can say it offers. The same fixed list as FEATURES in api/app/services/events.py, which checks it. */
export const FEATURES: Record<string, string> = {
  food_free: "Free food", food_for_sale: "Food for sale", vegetarian: "Vegetarian options", allergy_info: "Ingredients and allergens listed",
  step_free: "Step-free access", accessible_washroom: "Accessible washroom", seating: "Seating available", quiet_space: "Quiet space",
  asl: "ASL interpretation", french: "In French or bilingual", family: "Family friendly", childcare: "Childcare on site",
  pay_what_you_can: "Pay what you can", free_parking: "Free parking", bike_parking: "Bike parking", dogs: "Dogs welcome",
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

/** Where to say an event is: the typed place, or else the venue it's linked to. Null when
 *  it's online only or nothing is on record. */
export const placeName = (e: Pick<Ev, "location_text" | "venue" | "attendance_mode">): string | null =>
  e.location_text || (e.attendance_mode === "online" ? null : e.venue?.name || null);

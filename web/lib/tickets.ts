/** Event registration: tickets and their door codes. The API (app/services/registrations.py) checks everything. */

export type TicketEvent = {
  id: string; title: string; starts: string; ends?: string | null; place?: string | null; attendance_mode?: string | null;
  event_status: string; is_free: boolean; tickets: { name: string; price: number; currency?: string }[];
  organizer?: string | null; unavailable?: "review" | "removed" | null;
};
export type Ticket = {
  code: string; shown_code: string; scan: string; status: "active" | "cancelled"; name: string; party: number;
  created?: string | null; checked_in?: string | null; event: TicketEvent | null; google_wallet: boolean;
  /** Made while signed in. Those come from the account at sign-in and are never kept in the browser. */
  account?: boolean;
  /** Only on your own tickets: the last part of the private ticket link. */
  token?: string;
};
/** On an event's page when it takes registrations. Totals only. */
export type RegistrationStatus = {
  open: boolean; closed: string | null; party_max: number; capacity: number | null; spots_left: number | null; people: number;
};

const KEY = "fergie.tickets";
type Kept = { token: string; event_id: string };

/** Tickets made here without an account, so a guest can find theirs again, until they forget them on the ticket page.
 *  Only the links are kept. A signed-in person's tickets come from their account instead, so signing out leaves none behind. */
export function keptTickets(): Kept[] {
  if (typeof window === "undefined") return [];
  try {
    const list = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((k) => typeof k?.token === "string" && typeof k?.event_id === "string") : [];
  } catch {
    return [];
  }
}

function save(list: Kept[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage blocked: the ticket link still works */
  }
  window.dispatchEvent(new Event("fergie-tickets"));
}

export function keepTicket(token: string, event_id: string) {
  const list = keptTickets();
  if (!list.some((k) => k.token === token)) save([...list, { token, event_id }]);
}

export function forgetTicket(token: string) {
  save(keptTickets().filter((k) => k.token !== token));
}

export const ticketPath = (token: string) => `/tickets/${token}`;

/** "2 people", "1 person". */
export const people = (n: number) => `${n.toLocaleString("en-CA")} ${n === 1 ? "person" : "people"}`;

/** What to pay, for a paid event. Payment is between the person and the organizer. */
export function prices(e: Pick<TicketEvent, "is_free" | "tickets">): string | null {
  if (e.is_free) return null;
  if (!e.tickets.length) return "The organizer hasn't listed a price.";
  return e.tickets.map((t) => `${t.name} ${t.price === 0 ? "free" : `$${t.price}`}`).join(", ");
}

const icsTime = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/[,;]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");

/** A calendar file for one ticket's event. Without a listed end, it's put down as two hours. */
export function calendarFile(t: Ticket, link: string): string {
  const e = t.event!;
  const end = e.ends ?? new Date(Date.parse(e.starts) + 2 * 3600_000).toISOString();
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fergie//Tickets//EN", "BEGIN:VEVENT",
    `UID:ticket-${t.code}@fergie`, `DTSTAMP:${icsTime(new Date().toISOString())}`, `DTSTART:${icsTime(e.starts)}`, `DTEND:${icsTime(end)}`,
    `SUMMARY:${icsText(e.title)}`, ...(e.place ? [`LOCATION:${icsText(e.place)}`] : []),
    `DESCRIPTION:${icsText(`Ticket ${t.shown_code} for ${people(t.party)}. Your ticket: ${link}`)}`, `URL:${link}`,
    "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

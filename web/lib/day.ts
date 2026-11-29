import { clock } from "./clock";
import type { LatLon } from "./geo";

export type DayStop = {
  type: "business" | "place"; id: string; name: string; slot: string; interest: string; what: string | null;
  description: string | null; arrive: string; leave: string; choices: number;
  travel: { how: "walk" | "drive"; metres: number; minutes: number } | null;
  hours: string[][] | null; special_note: string | null; hours_note: string | null; call_first: boolean;
  step_free: string | null; street: string | null; phone: string | null; geo: LatLon;
};
export type DayEvent = {
  id: string; title: string; starts: string; ends: string | null; event_status: string; is_free: boolean;
  online: boolean; place: string | null; during_visit: boolean;
};
export type DayPlan = {
  date: string; today: string; last_date: string; start: string; ends: string; start_moved: boolean; by: "walk" | "car";
  holiday: boolean; interests: { id: string; label: string }[]; stops: DayStop[];
  unlisted: { id: string; name: string; what: string | null; phone: string | null }[];
  events: DayEvent[]; notices: { id: string; kind: string | null; text: string; street: string | null }[];
};

export const INTERESTS: [string, string][] = [["eat", "Food and drink"], ["shops", "Shops"], ["arts", "Arts and museums"],
  ["farms", "Farms and markets"], ["outdoors", "Parks and trails"]];
export const DEFAULT_INTERESTS = ["eat", "shops", "outdoors"];
export const LENGTHS: [number, string][] = [[3, "A few hours"], [5, "Half a day"], [8, "A whole day"]];
export const STARTS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];
/** A colour for each interest. The tag also says it in words. */
export const TONE: Record<string, string> = { eat: "tone-brown", shops: "tone-blue", arts: "tone-purple", farms: "tone-green", outdoors: "tone-teal" };

export type DaySearch = { date?: string; start?: string; hours?: string; interest?: string | string[]; by?: string; seed?: string; skip?: string | string[] };
export type Choices = { date: string; start: string; hours: number; interest: string[]; by: "walk" | "car"; seed: number; skip: string[] };

const many = (v?: string | string[]) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
/** A real calendar date, so a mistyped address such as December 32 doesn't reach the server. */
function isDay(v?: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v ?? "")) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
export const newSeed = () => Math.floor(Math.random() * 1e6) + 1;

/** What the address asks for, with anything unreadable replaced by the usual choice. */
export function readChoices(sp: DaySearch, fallbackDate: string): Choices {
  const interest = [...new Set(many(sp.interest))].filter((i) => INTERESTS.some(([id]) => id === i));
  const hours = Number(sp.hours);
  const seed = Number(sp.seed);
  return {
    date: isDay(sp.date) ? sp.date! : fallbackDate,
    start: /^([01]\d|2[0-1]):[0-5]\d$/.test(sp.start ?? "") ? sp.start! : "10:00",
    hours: Number.isInteger(hours) && hours >= 2 && hours <= 10 ? hours : 5,
    interest: interest.length ? interest : DEFAULT_INTERESTS,
    by: sp.by === "car" ? "car" : "walk",
    seed: Number.isInteger(seed) && seed > 0 && seed <= 2 ** 31 ? seed : 0,
    skip: many(sp.skip).filter((s) => /^[a-z0-9_-]{1,64}$/.test(s)).slice(-40),
  };
}

export function dayQuery(c: Choices): string {
  const q = new URLSearchParams({ date: c.date, start: c.start, hours: String(c.hours), by: c.by, seed: String(c.seed) });
  c.interest.forEach((i) => q.append("interest", i));
  c.skip.forEach((s) => q.append("skip", s));
  return q.toString();
}

export const span = (s: { arrive: string; leave: string }) => `${clock(s.arrive)} to ${clock(s.leave)}`;
export const far = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
export const travelWords = (t: NonNullable<DayStop["travel"]>) =>
  `About ${t.minutes} min ${t.how === "walk" ? "on foot" : "by car"} · ${far(t.metres)} in a straight line`;
export const ACCESS: Record<string, string> = { yes: "Step-free: yes", limited: "Step-free: limited", no: "Not step-free" };

/** Why this place is here, said plainly. */
export const whyPicked = (s: DayStop) =>
  s.choices === 1 ? "This was the only place we found that fit this time." : `We picked this at random from ${s.choices} places that fit.`;

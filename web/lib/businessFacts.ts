import { printDay } from "./eventRange";
import type { Business, HoursException } from "./types";

/** Languages in the seed, by their codes. Anything else falls back to the browser's own name for it. */
const LANGUAGES: Record<string, string> = { en: "English", fr: "French", ar: "Arabic", hi: "Hindi", pa: "Punjabi",
  pdc: "Pennsylvania German", pl: "Polish", vi: "Vietnamese" };
export function languageName(code: string): string {
  if (LANGUAGES[code]) return LANGUAGES[code];
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code; } catch { return code; }
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthDay = (md: string) => `${MONTHS[Number(md.slice(0, 2)) - 1]} ${Number(md.slice(3, 5))}`;

/** "Open from April 15 to October 15 each year." */
export const seasonText = (s: NonNullable<Business["seasonal"]>) => `Open from ${monthDay(s.open_from)} to ${monthDay(s.open_to)} each year.`;

/**
 * The season that's on now, or the next one, as real dates. A season can run over New Year (October to March).
 * Search engines need dates, not a yearly pattern.
 */
export function seasonWindow(s: NonNullable<Business["seasonal"]>, today: string): { from: string; to: string } {
  const year = Number(today.slice(0, 4));
  const wraps = s.open_from > s.open_to;
  for (const y of [year - 1, year, year + 1]) {
    const from = `${y}-${s.open_from}`, to = `${wraps ? y + 1 : y}-${s.open_to}`;
    if (to >= today) return { from, to };
  }
  return { from: `${year + 1}-${s.open_from}`, to: `${wraps ? year + 2 : year + 1}-${s.open_to}` };
}

/** Whether a day falls in the season. The same rule as open-now on the server: outside it, the business is closed. */
function inSeason(s: Business["seasonal"], day: string): boolean {
  if (!s) return true;
  const md = day.slice(5);
  return s.open_from <= s.open_to ? s.open_from <= md && md <= s.open_to : md >= s.open_from || md <= s.open_to;
}

/** Holidays and other special days from today on, soonest first. Days outside the season are left out: it's closed then anyway. */
export const upcomingExceptions = (b: Business, today: string, limit = 8): HoursException[] =>
  [...(b.hours_exceptions ?? [])].filter((e) => e.date >= today && inSeason(b.seasonal, e.date))
    .sort((a, c) => a.date.localeCompare(c.date)).slice(0, limit);

export function exceptionHours(e: HoursException): string {
  if (e.closed || !e.hours?.length) return "Closed";
  return e.hours.map(([o, c]) => `${o}–${c}`).join(", ");
}
export const exceptionDay = (e: HoursException) => printDay(e.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

const SOCIAL: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", x: "X", twitter: "X", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn" };
/** The business's own accounts elsewhere, as links. Only web addresses are kept. */
export const socialLinks = (b: Business): { label: string; url: string }[] =>
  Object.entries(b.social ?? {}).filter(([, url]) => typeof url === "string" && /^https?:\/\//.test(url))
    .map(([k, url]) => ({ label: SOCIAL[k] ?? k.charAt(0).toUpperCase() + k.slice(1), url: url as string }));

/** "scottish" -> "Scottish", "fish_and_chips" -> "Fish and chips". */
export const capital = (s: string) => { const t = s.replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };

export type Business = {
  id: string; name: string; category: string; subcategory?: string; description?: string; status: string;
  address?: { street?: string; neighbourhood?: string; town?: string; province?: string };
  geo?: { lat: number; lon: number }; phone?: string | null; website?: string | null; booking_url?: string | null;
  hours?: Record<string, string[][]> | null; hours_note?: string | null; price_level?: string | null;
  tags?: string[]; payment?: string[]; attributes?: Record<string, unknown>;
  owner_content?: { text?: string; edited?: string } | null; deals?: Deal[];
  claim_status: string; open_now: boolean | null; hours_group?: "open" | "unlisted" | "closed" | "gone"; schema_type?: string; last_updated?: string;
  today: { day: string; ranges: string[][]; note?: string | null; in_season: boolean };
  /** When it closes or next opens, as town clock times (business page only). Null where the listing doesn't say. */
  visit?: { closes: string | null; opens: string | null };
  sources?: { fields: string[]; source: string; as_of: string }[];
  hours_exceptions?: HoursException[] | null; seasonal?: { open_from: string; open_to: string } | null;
  social?: Record<string, string> | null; cuisine?: string[] | null; languages?: string[] | null; area_served?: string | null;
  founded_year?: number | null; accepting_new_patients?: boolean | null; credentials?: string[] | null;
  history?: { year: number; event: string }[] | null;
  /** A note about the listing itself, like a seasonal move or an honour box. */
  data_note?: string | null;
  /** Deals whose window includes today. */
  live_deals?: Deal[];
  /** The verified owner's unexpired updates, newest first (business page only). */
  updates?: OwnerUpdate[];
  /** Hours changes the owner posted since the hours were last checked (business page only). */
  hours_updates?: OwnerUpdate[];
};
export type HoursException = { date: string; closed?: boolean; hours?: string[][] | null; note?: string | null };
export type Deal = { text: string; url?: string | null; starts?: string | null; ends?: string | null };
export type OwnerUpdate = { id: string; kind: string; created: string; expires?: string | null; text: string; url?: string | null; reactions?: Record<string, number> };
export type Category = { id: string; name: string; count: number };
export type Notice = { id: string; kind: string; severity: string; issued: string; expires?: string | null; resolved?: string | null;
  street?: string | null; neighbourhood?: string | null; text: string; source: string; edited?: string | null; starts?: string | null;
  state?: "active" | "upcoming" | "resolved" | "expired";
  location?: { lat: number; lon: number; basis: "street" | "neighbourhood" } | null };
export type Gap = { key: string; label: string; example_queries: string[]; visitors: number; searches: number;
  zero_result_share: number;
  /** The trend line: people in the few weeks up to each point, rounded down. Under the privacy limit it is null: the server never sends it. */
  trend_visitors: (number | null)[]; out_of_town_share: number | null;
  trend: "rising" | "steady" | "falling" | "unclear";
  closest_businesses: { id: string; name: string }[] };
export type Gaps = { gaps: Gap[]; hidden_small_signals: number; min_visitors: number; searches_analysed: number;
  count_step: number; weeks: number; window_weeks: number; windows: { from: string; to: string }[];
  period: { from: string; to: string } };
/** Each trend label, with its tag colour. */
export const TREND: Record<Gap["trend"], [string, string]> = {
  rising: ["More searchers lately", "tag-green"], steady: ["No clear change", "tag-plain"],
  falling: ["Fewer searchers lately", "tag-yellow"], unclear: ["Too few to compare", "tag-plain"],
};
/** A gap's address on the site. Keys are plain words separated by spaces. */
export const gapPath = (g: { key: string }) => `/insights/${g.key.replace(/ /g, "-")}`;

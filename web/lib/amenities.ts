/**
 * What a business offers, read from and written to its premises facts (`attributes`, OpenStreetMap style).
 * Each option is one attribute: chosen means the attribute has one of its "on" values. A missing
 * attribute means unknown, so an option that was never chosen stays unknown; only taking an option
 * away records that it isn't offered. The API checks the values (AMENITY_VALUES in api/app/services/validate.py).
 */
export type Amenity = { label: string; path: string; on: string[]; set: string; off: string; group: string };

const yes = (label: string, path: string, group: string, extra: string[] = []): Amenity =>
  ({ label, path, on: ["yes", ...extra], set: "yes", off: "no", group });

export const AMENITIES: Record<string, Amenity> = {
  step_free: yes("Step-free access", "wheelchair", "Access"),
  partly_step_free: { label: "Partly step-free", path: "wheelchair", on: ["limited"], set: "limited", off: "no", group: "Access" },
  accessible_washroom: yes("Accessible washroom", "toilets_wheelchair", "Access"),
  changing_table: yes("Baby changing table", "changing_table", "Access"),
  quiet_hours: yes("Quiet hours", "quiet_hours", "Access"),
  french: yes("Service in French", "service_fr", "Access"),
  pay_what_you_can: yes("Pay what you can or sliding scale", "pay_what_you_can", "Access"),
  vegetarian: yes("Vegetarian options", "diet.vegetarian", "Food", ["limited"]),
  vegan: yes("Vegan options", "diet.vegan", "Food", ["limited"]),
  gluten_free: yes("Gluten-free options", "diet.gluten_free", "Food", ["limited"]),
  halal: yes("Halal options", "diet.halal", "Food", ["limited"]),
  organic: yes("Organic products", "organic", "Food"),
  indoor_seating: yes("Indoor seating", "indoor_seating", "Comfort"),
  outdoor_seating: yes("Outdoor seating", "outdoor_seating", "Comfort", ["patio", "garden", "sidewalk"]),
  air_conditioning: yes("Air conditioning", "air_conditioning", "Comfort"),
  wifi: { label: "Wi-Fi", path: "internet_access", on: ["wlan", "yes"], set: "wlan", off: "no", group: "Comfort" },
  kid_friendly: yes("Kid friendly", "kid_friendly", "Comfort"),
  dogs: yes("Dogs welcome inside", "dog", "Comfort", ["leashed"]),
  takeaway: yes("Takeout", "takeaway", "Service", ["only"]),
  delivery: yes("Delivery", "delivery", "Service"),
  reservation: yes("Takes reservations", "reservation", "Service", ["recommended", "required"]),
  second_hand: yes("Second-hand goods", "second_hand", "Service", ["only"]),
};

export const AMENITY_LABELS: Record<string, string> = Object.fromEntries(Object.entries(AMENITIES).map(([k, a]) => [k, a.label]));

type Attrs = Record<string, unknown> | null | undefined;

const valueAt = (attrs: Attrs, path: string): unknown =>
  path.split(".").reduce<unknown>((d, part) => (d && typeof d === "object" ? (d as Record<string, unknown>)[part] : undefined), attrs ?? undefined);

/** Options the facts say are offered. */
export const offered = (attrs: Attrs) =>
  Object.keys(AMENITIES).filter((k) => AMENITIES[k].on.includes(String(valueAt(attrs, AMENITIES[k].path))));

/** Options the facts say are not offered. Unknown ones are in neither list. Partly step-free counts as offered, so step-free isn't listed as missing. */
export const notOffered = (attrs: Attrs) => {
  const on = new Set(offered(attrs).map((k) => AMENITIES[k].path));
  return Object.keys(AMENITIES).filter((k) => {
    const a = AMENITIES[k];
    return valueAt(attrs, a.path) === a.off && !on.has(a.path) && !(k === "partly_step_free");
  });
};

/** Two options for the same fact (step-free, partly step-free) can't both be chosen: the newest wins. */
export function keepOnePerFact(previous: string[], next: string[]): string[] {
  const added = next.filter((k) => !previous.includes(k));
  return next.filter((k) => added.includes(k) || !added.some((a) => AMENITIES[a]?.path === AMENITIES[k]?.path));
}

/** The `attributes.*` changes that turn the old choice into the new one. */
export function attributeChanges(before: string[], after: string[]): Record<string, string> {
  const changes: Record<string, string> = {};
  for (const k of after) if (!before.includes(k)) changes[`attributes.${AMENITIES[k].path}`] = AMENITIES[k].set;
  for (const k of before) {
    const path = AMENITIES[k].path;
    if (!after.includes(k) && !after.some((x) => AMENITIES[x].path === path)) changes[`attributes.${path}`] = AMENITIES[k].off;
  }
  return changes;
}

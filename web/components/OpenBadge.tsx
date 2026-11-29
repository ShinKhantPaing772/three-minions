import type { Business } from "@/lib/types";

export type HoursGroup = "open" | "unlisted" | "closed" | "gone";

export const HOURS_LABEL: Record<HoursGroup, string> = { open: "Open now", unlisted: "Hours not listed", closed: "Closed now", gone: "Permanently closed" };

/** A tick, a question mark, a clock and a cross, so the four don't depend on colour. */
const ICONS: Record<HoursGroup, string> = {
  open: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l2.8 2.8L16.5 9.5",
  unlisted: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5h.01",
  closed: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2",
  gone: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9l6 6M15 9l-6 6",
};

export const hoursGroup = (b: Pick<Business, "status" | "open_now">): HoursGroup =>
  b.status === "closed" ? "gone" : b.open_now === null ? "unlisted" : b.open_now ? "open" : "closed";

export function HoursIcon({ group, size = 15 }: { group: HoursGroup; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={ICONS[group]} />
    </svg>
  );
}

export function OpenBadge({ b }: { b: Business }) {
  const group = hoursGroup(b);
  return <span className={`hours-${group} kind-tag hours-tag`}><HoursIcon group={group} />{HOURS_LABEL[group]}</span>;
}

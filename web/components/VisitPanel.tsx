import { HoursIcon, HOURS_LABEL, hoursGroup } from "@/components/OpenBadge";
import { clockRanges, dayAndTime, longDay, openUntil } from "@/lib/clock";
import type { Business } from "@/lib/types";

/**
 * The first thing on a business page: can you go now, if not when, and what are today's hours. Only
 * what the listing says: where it doesn't give a next opening, the panel says so. The ways to get in
 * touch are passed in, so they sit with the answer.
 */
export function VisitPanel({ b, today, children }: { b: Business; today: string; children?: React.ReactNode }) {
  const group = hoursGroup(b);
  const opens = b.visit?.opens, closes = b.visit?.closes ?? null;
  const headline = group === "open" ? openUntil(closes, today)
    : group === "closed" ? (opens ? `Opens ${dayAndTime(opens, today)}` : "Next opening isn’t listed")
    : group === "unlisted" ? "Check before you go" : "This business has closed for good";
  return (
    <section aria-labelledby="visit" className={`hours-${group} space-y-4 rounded-xl border-2 border-[var(--kind-ink)] bg-[var(--kind-wash)] p-5 sm:p-6`}>
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[var(--kind-ink)]">
          <HoursIcon group={group} size={18} />{HOURS_LABEL[group]}
        </p>
        <h2 id="visit" className="font-serif text-3xl leading-tight tracking-tight text-ink sm:text-4xl">{headline}</h2>
        {group === "unlisted" && <p className="text-base text-body">The listing doesn&apos;t say when it&apos;s open.</p>}
        {(group === "open" || group === "closed") && (
          <p className="text-base text-body">
            {b.today.ranges.length ? `${longDay(today)} hours: ${clockRanges(b.today.ranges)}` : `Closed all day today, ${longDay(today)}`}
            {!b.today.in_season && " · closed for the season"}
          </p>
        )}
      </div>
      {/* Whatever could change that answer is said right beside it. */}
      {group !== "gone" && (b.today.note || b.hours_note || !!b.hours_updates?.length) && (
        <ul className="space-y-1 rounded-lg bg-surface px-3 py-2 text-sm text-ink">
          {b.today.note && <li><strong className="font-semibold">Today:</strong> {b.today.note}</li>}
          {b.hours_note && <li>{b.hours_note}</li>}
          {!!b.hours_updates?.length && (
            <li><strong className="font-semibold">The owner has posted a change to hours.</strong> <a href="#hours" className="link">Read it with the hours</a></li>
          )}
        </ul>
      )}
      {children}
    </section>
  );
}

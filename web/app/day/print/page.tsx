import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { PrintButton } from "@/components/PrintButton";
import { serverApi } from "@/lib/api";
import { clock, clockRanges } from "@/lib/clock";
import { dayQuery, readChoices, span, travelWords, type DayPlan, type DaySearch } from "@/lib/day";
import { addDays, printDay, townToday } from "@/lib/eventRange";
import { STATUS, timeOnly } from "@/lib/events";
import { qrSvg, SITE_URL } from "@/lib/qr";

export const metadata: Metadata = { title: "A day in Fergie to print", robots: { index: false } };

/** A visit on paper, for a pocket or the car (Corkboard bounty). The code opens the same plan online. */
export default async function DayPrint({ searchParams }: { searchParams: Promise<DaySearch> }) {
  const choices = readChoices(await searchParams, townToday());
  if (!choices.seed || choices.date < townToday() || choices.date > addDays(townToday(), 90)) redirect(`/day?${dayQuery(choices)}`);
  const query = dayQuery(choices);
  const [plan, qr] = await Promise.all([serverApi<DayPlan>(`/day-plan?${query}`), qrSvg(`/day?${query}`)]);
  const during = plan.events.filter((e) => e.during_visit);

  return (
    <div className="week-sheet mx-auto max-w-2xl space-y-5 print:max-w-none print:space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <BackLink href={`/day?${query}`}>Back to the plan</BackLink>
        <PrintButton />
      </div>
      <div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-3 print:pb-1.5">
        <div>
          <h1 className="page-title">A day in Fergie</h1>
          <p className="text-lg">{printDay(plan.date, { weekday: "long", month: "long", day: "numeric" })}, {clock(plan.start)} to {clock(plan.ends)}</p>
          <p className="text-sm">Fergie is a fictional town.</p>
        </div>
        <div className="w-28 shrink-0 text-center print:w-24">
          <div dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="text-xs">Scan for this plan</p>
        </div>
      </div>
      {plan.holiday && <p className="border-2 border-ink px-3 py-2 text-sm font-semibold text-ink">This might be a holiday, so call before you head out.</p>}
      {plan.stops.length ? (
        <ol className="space-y-3 print:space-y-1.5">
          {plan.stops.map((s, i) => (
            <li key={s.id} className="grid break-inside-avoid grid-cols-[1.75rem_minmax(0,1fr)] gap-3 border-b border-edge pb-2 text-sm print:pb-1 print:text-xs">
              <span className="text-lg font-bold text-ink print:text-base">{i + 1}.</span>
              <div className="min-w-0 break-words">
                {s.travel && <p className="text-body">{travelWords(s.travel)}</p>}
                <p className="text-ink"><strong>{span(s)}: {s.name}</strong> ({s.slot.toLowerCase()})</p>
                <p>{[s.street, s.phone, s.hours ? `Listed hours: ${clockRanges(s.hours)}` : s.type === "place" ? "No listed hours" : null].filter(Boolean).join(" · ")}</p>
                {s.hours_note && <p>Owner&apos;s note: {s.hours_note}</p>}
                {s.call_first && <p><strong>Call first:</strong> they haven&apos;t shared hours for this date.</p>}
              </div>
            </li>
          ))}
        </ol>
      ) : <p>We couldn&apos;t find anything that fits.</p>}
      {!!during.length && (
        <section className="break-inside-avoid">
          <h2 className="border-b border-edge pb-1 font-serif text-xl text-ink print:text-base">On during your visit</h2>
          <ul className="text-sm print:text-xs">
            {during.map((e) => <li key={`${e.id}-${e.starts}`}>{STATUS[e.event_status] && <strong className="uppercase">{STATUS[e.event_status]}: </strong>}{timeOnly(e.starts)} · <strong className="text-ink">{e.title}</strong>{e.place ? ` · ${e.place}` : ""}</li>)}
          </ul>
        </section>
      )}
      {!!plan.notices.length && <p className="text-sm print:text-xs">{plan.notices.length} town {plan.notices.length === 1 ? "notice applies" : "notices apply"} that day. Check {SITE_URL.replace(/^https?:\/\//, "")}/notices before you go.</p>}
      <p className="border-t border-edge pt-2 text-xs">
        Printed {printDay(townToday(), { month: "long", day: "numeric" })}. Hours can change. Travel times are a rough guess, not routes.
        When several places would work, we pick one at random. Nobody can pay to be picked.
      </p>
    </div>
  );
}

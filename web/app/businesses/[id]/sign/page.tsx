import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Poster, PosterFact } from "@/components/Poster";
import { serverApiIfFound } from "@/lib/api";
import { clip } from "@/lib/site";
import type { Business } from "@/lib/types";

export const metadata: Metadata = { title: "Business flyer" };

const DAYS: [string, string][] = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
type Facts = { sources: Record<string, { source: string; as_of: string }> };

/** A shop-window sign, which is also the business's flyer: scan to see hours, call or book, always current (Corkboard bounty). */
export default async function Sign({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [b, facts] = await Promise.all([serverApiIfFound<Business>(`/businesses/${id}`), serverApiIfFound<Facts>(`/businesses/${id}/facts`)]);
  if (!b) notFound();
  const closed = b.status === "closed";
  const hours = facts?.sources.hours;
  const website = b.website?.replace(/^https?:\/\//, "").replace(/\/$/, "");

  // A short listing gets the roomy layout, like the other posters. A long one is set closer.
  const crowded = (b.description?.length ?? 0) + (b.hours_note?.length ?? 0) > 130;

  return (
    <Poster back={{ href: `/businesses/${id}`, label: "Back to the business" }}
      look={{ icon: "pin", band: closed ? "bg-red-wash text-red-ink" : "bg-green-wash text-green-ink" }}
      headline={(b.subcategory ?? b.category).replace(/[_-]/g, " ")} kicker="Fergie local business"
      warning={closed ? { text: "Listed as permanently closed", tone: "red" } : null}
      title={b.name} tight={crowded} path={`/businesses/${id}`} scan={closed ? "Scan for the latest on this business" : "Scan for today's hours and how to reach us"}
      footnote={hours && b.hours && !closed ? `Hours from: ${hours.source}, ${hours.as_of}.` : `Details as of ${b.last_updated}.`}>
      {b.description && <p className="mx-auto max-w-lg break-words text-lg leading-relaxed text-ink print:max-w-none print:text-base print:leading-snug">{clip(b.description, 280)}</p>}
      <dl className="mx-auto grid max-w-lg gap-3 text-left print:max-w-none print:grid-cols-2 print:gap-x-6 print:gap-y-2">
        {b.address?.street && <PosterFact icon="pin" label="Find us"><strong>{b.address.street}</strong></PosterFact>}
        {b.phone && <PosterFact icon="phone" label="Call"><strong>{b.phone}</strong></PosterFact>}
        {website && <PosterFact icon="globe" label="Website"><strong className="break-all text-base">{website}</strong></PosterFact>}
      </dl>
      {/* A closed business has no hours to advertise. */}
      {!closed && (
        <section aria-labelledby="sign-hours" className="mx-auto max-w-sm border-2 border-ink px-4 py-3 print:py-2">
          <h2 id="sign-hours" className="text-sm font-bold uppercase tracking-[0.2em] text-ink">Hours</h2>
          {b.hours ? (
            <table className="mt-1 w-full text-base tabular-nums text-ink print:text-sm"><tbody className="divide-y divide-ink/15">
              {DAYS.map(([d, label]) => (
                <tr key={d}>
                  <th scope="row" className="py-1 pr-3 text-left font-medium print:py-0.5">{label}</th>
                  <td className="py-1 text-right print:py-0.5">{b.hours?.[d]?.length ? b.hours[d].map(([o, c]) => `${o}–${c}`).join(", ") : "Closed"}</td>
                </tr>
              ))}
            </tbody></table>
          ) : <p className="mt-1">Hours not known.</p>}
          {b.hours_note && <p className="mt-2 break-words text-sm">{b.hours_note}</p>}
        </section>
      )}
    </Poster>
  );
}

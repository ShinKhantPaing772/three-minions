import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BusinessActions } from "@/components/BusinessActions";
import { OpenBadge } from "@/components/OpenBadge";
import { Track } from "@/components/Track";
import { serverApi } from "@/lib/api";
import type { Business } from "@/lib/types";

type Facts = { sources: Record<string, { source: string; as_of: string }>; last_updated?: string };
const DAYS: [string, string][] = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];

async function load(id: string) {
  try {
    return await Promise.all([serverApi<Business>(`/businesses/${id}`), serverApi<Facts>(`/businesses/${id}/facts`)]);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const data = await load((await params).id);
  if (!data) return { title: "Not found" };
  const [b] = data;
  const description = `${b.subcategory ?? ""} in Fergie, ON. ${b.description ?? ""}`.trim();
  return { title: b.name, description, openGraph: { title: `${b.name} · Fergie`, description, type: "website" } };
}

/** schema.org data so search engines and AI assistants can read who, where and when (Lighthouse Keeper). */
function jsonLd(b: Business) {
  const spec = Object.entries(b.hours ?? {}).flatMap(([day, ranges]) =>
    (ranges ?? []).map(([opens, closes]) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: DAYS.find(([d]) => d === day)?.[1],
      opens, closes,
    })));
  return {
    "@context": "https://schema.org", "@type": b.schema_type ?? "LocalBusiness", name: b.name,
    description: b.description, telephone: b.phone ?? undefined, url: b.website ?? undefined,
    priceRange: b.price_level ?? undefined,
    address: { "@type": "PostalAddress", streetAddress: b.address?.street, addressLocality: b.address?.town ?? "Fergie", addressRegion: b.address?.province ?? "ON", addressCountry: "CA" },
    geo: b.geo ? { "@type": "GeoCoordinates", latitude: b.geo.lat, longitude: b.geo.lon } : undefined,
    openingHoursSpecification: spec.length ? spec : undefined,
  };
}

function Source({ facts, field }: { facts: Facts; field: string }) {
  const s = facts.sources[field];
  if (!s) return null;
  return <span className="ml-2 text-xs opacity-60">{s.source}, {s.as_of}</span>;
}

export default async function BusinessPage({ params }: { params: Promise<{ id: string }> }) {
  const data = await load((await params).id);
  if (!data) notFound();
  const [b, facts] = data;
  const mapUrl = b.geo ? `https://www.openstreetmap.org/?mlat=${b.geo.lat}&mlon=${b.geo.lon}#map=18/${b.geo.lat}/${b.geo.lon}` : null;

  return (
    <article className="space-y-6 max-w-2xl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(b)).replace(/</g, "\\u003c") }} />
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold">{b.name}</h1>
        <p className="opacity-70">{b.subcategory} · {b.address?.neighbourhood?.replace("-", " ")}</p>
        <OpenBadge b={b} />
        {b.claim_status === "verified" && <p className="text-xs opacity-70">Run by a verified owner</p>}
      </header>

      <div className="flex flex-wrap gap-2">
        {b.phone && <a data-contact="call" href={`tel:${b.phone}`} className="rounded-md bg-foreground text-background px-4 py-2 text-sm">Call {b.phone}</a>}
        {b.website && <a data-contact="website" href={b.website} rel="noopener" className="rounded-md border px-4 py-2 text-sm">Website</a>}
        {b.booking_url && <a data-contact="booking" href={b.booking_url} rel="noopener" className="rounded-md border px-4 py-2 text-sm">Book</a>}
        {mapUrl && <a data-contact="directions" href={mapUrl} rel="noopener" className="rounded-md border px-4 py-2 text-sm">Map</a>}
      </div>

      {b.description && <p>{b.description}<Source facts={facts} field="description" /></p>}
      {b.owner_content?.text && (
        <blockquote className="border-l-4 pl-4 text-sm">
          <p>{b.owner_content.text}</p>
          <footer className="text-xs opacity-60 mt-1">From the owner, {b.owner_content.edited}</footer>
        </blockquote>
      )}

      <section>
        <h2 className="font-semibold">Hours<Source facts={facts} field="hours" /></h2>
        {b.hours_note && <p className="text-sm">{b.hours_note}</p>}
        {b.today.note && <p className="text-sm font-medium">Today: {b.today.note}</p>}
        <table className="mt-2 text-sm">
          <tbody>
            {DAYS.map(([d, label]) => (
              <tr key={d} className={d === b.today.day ? "font-semibold" : ""}>
                <td className="pr-6">{label}</td>
                <td>{b.hours?.[d]?.length ? b.hours[d].map(([o, c]) => `${o}–${c}`).join(", ") : "Closed"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="text-sm space-y-1">
        <h2 className="font-semibold">Where</h2>
        <p>{b.address?.street}, Fergie<Source facts={facts} field="address" /></p>
        {b.payment?.length ? <p>Pays with: {b.payment.join(", ")}</p> : null}
      </section>

      <p className="text-xs opacity-60">Last updated {facts.last_updated ?? b.last_updated}. Every fact shows where it came from.</p>
      <Track event="page_view" businessId={b.id} />
      <BusinessActions id={b.id} name={b.name} claimStatus={b.claim_status} />
    </article>
  );
}

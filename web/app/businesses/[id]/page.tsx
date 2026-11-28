import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BusinessActions } from "@/components/BusinessActions";
import { Icon } from "@/components/Icon";
import { OpenBadge } from "@/components/OpenBadge";
import { Track } from "@/components/Track";
import { TownMap } from "@/components/TownMap";
import { fromSquare, type MapPlace } from "@/lib/geo";
import { serverApi, serverApiIfFound } from "@/lib/api";
import { clip, pageMeta } from "@/lib/site";
import type { Business } from "@/lib/types";

type Facts = { sources: Record<string, { source: string; as_of: string }>; last_updated?: string };
const DAYS: [string, string][] = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];

async function load(id: string) {
  const [b, facts] = await Promise.all([serverApiIfFound<Business>(`/businesses/${id}`), serverApiIfFound<Facts>(`/businesses/${id}/facts`)]);
  return b && facts ? ([b, facts] as const) : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const data = await load((await params).id);
  if (!data) return { title: "Not found" };
  const [b] = data;
  const path = `/businesses/${b.id}`;
  const description = clip(`${b.subcategory ?? b.category} in Fergie, ON. ${b.description ?? ""}`);
  return pageMeta({ title: b.name, shareTitle: `${b.name} · Fergie`, description, path, image: `${path}/opengraph-image` });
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
  return <span className="meta mt-1 block font-normal tracking-normal">{s.source}, {s.as_of}</span>;
}

export default async function BusinessPage({ params }: { params: Promise<{ id: string }> }) {
  const data = await load((await params).id);
  if (!data) notFound();
  const [b, facts] = data;
  const town = b.geo ? await serverApi<{ places: MapPlace[] }>("/town").catch(() => null) : null;
  const mapUrl = b.geo ? `https://www.openstreetmap.org/?mlat=${b.geo.lat}&mlon=${b.geo.lon}#map=18/${b.geo.lat}/${b.geo.lon}` : null;

  return (
    <article className="mx-auto max-w-4xl space-y-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(b)).replace(/</g, "\\u003c") }} />
      <header className="rise space-y-4 border-b border-line pb-8">
        <p className="eyebrow">{[b.subcategory, b.address?.neighbourhood?.replace("-", " ")].filter(Boolean).join(" · ")}</p>
        <h1 className="page-title">{b.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <OpenBadge b={b} />
          {b.claim_status === "verified" && <span className="tag tag-blue">Run by a verified owner</span>}
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          {b.phone && <a data-contact="call" href={`tel:${b.phone}`} className="btn btn-primary"><Icon name="phone" />Call {b.phone}</a>}
          {b.website && <a data-contact="website" href={b.website} rel="noopener" className="btn btn-secondary"><Icon name="globe" />Website</a>}
          {b.booking_url && <a data-contact="booking" href={b.booking_url} rel="noopener" className="btn btn-secondary"><Icon name="calendar" />Book</a>}
          {mapUrl && <a data-contact="directions" href={mapUrl} rel="noopener" className="btn btn-secondary"><Icon name="pin" />Map</a>}
        </div>
      </header>

      <div className="grid items-start gap-4 md:grid-cols-5">
        <div className="space-y-4 md:col-span-3">
          {b.description && <div className="card"><p>{b.description}</p><Source facts={facts} field="description" /></div>}
          {b.owner_content?.text && (
            <blockquote className="card bg-bone">
              <p className="font-serif text-xl leading-snug tracking-tight text-ink">{b.owner_content.text}</p>
              <footer className="meta mt-3">From the owner, {b.owner_content.edited}</footer>
            </blockquote>
          )}
          <section className="card space-y-2 text-sm">
            <h2 className="section-title">Where</h2>
            <p>{b.address?.street}, Fergie</p>
            <Source facts={facts} field="address" />
            {b.payment?.length ? <p>Pays with: {b.payment.join(", ")}</p> : null}
            {b.geo && (
              <div className="space-y-3 pt-2">
                <p className="font-medium text-ink">{fromSquare(b.geo)}</p>
                <TownMap single businesses={[b]} places={town?.places ?? []} />
                <Link href={`/directory?view=map&focus=${b.id}`} className="btn btn-secondary">See it on the town map</Link>
              </div>
            )}
          </section>
        </div>

        <section className="card space-y-3 md:col-span-2">
          <div>
            <h2 className="section-title">Hours</h2>
            <Source facts={facts} field="hours" />
          </div>
          {b.hours_note && <p className="text-sm">{b.hours_note}</p>}
          {b.today.note && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">Today: {b.today.note}</p>}
          {b.hours ? (
            <table className="w-full text-sm tabular-nums">
              <tbody className="divide-y divide-line">
                {DAYS.map(([d, label]) => (
                  <tr key={d} className={d === b.today.day ? "font-semibold text-ink" : ""}>
                    <th scope="row" className="py-1.5 pr-3 text-left font-[inherit]">{label}</th>
                    <td className="py-1.5 text-right">{b.hours?.[d]?.length ? b.hours[d].map(([o, c]) => `${o}–${c}`).join(", ") : "Closed"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-sm text-muted">Hours not known.</p>}
        </section>
      </div>

      <Track event="page_view" businessId={b.id} />
      <BusinessActions id={b.id} name={b.name} claimStatus={b.claim_status} hours={b.hours} />
      <p className="meta">Last updated {facts.last_updated ?? b.last_updated}. Every fact shows where it came from.</p>
    </article>
  );
}

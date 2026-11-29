import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BusinessActions } from "@/components/BusinessActions";
import { BusinessEditProvider, EditableAmenities, EditableContact, EditableHours, EditableText, EditBar } from "@/components/BusinessEdit";
import { Icon } from "@/components/Icon";
import { AMENITIES, notOffered, offered } from "@/lib/amenities";
import { OpenBadge } from "@/components/OpenBadge";
import { Reactions, ReactionsProvider } from "@/components/Reactions";
import { ShoutoutForm } from "@/components/ShoutoutForm";
import { Track } from "@/components/Track";
import { TownMap } from "@/components/TownMap";
import { capital, exceptionDay, exceptionHours, languageName, seasonText, seasonWindow, socialLinks, upcomingExceptions } from "@/lib/businessFacts";
import { townToday } from "@/lib/eventRange";
import { dateTime } from "@/lib/format";
import { fromSquare, type MapPlace } from "@/lib/geo";
import { serverApi, serverApiIfFound } from "@/lib/api";
import { clip, pageMeta } from "@/lib/site";
import type { Business, Deal, OwnerUpdate } from "@/lib/types";

type Facts = { sources: Record<string, { source: string; as_of: string }>; last_updated?: string };
const DAYS: [string, string][] = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
const UPDATE_KINDS: Record<string, string> = { announcement: "Announcement", new_in: "New in", hiring: "Hiring", event: "Event", hours_change: "Hours change" };
const postedOn = (u: OwnerUpdate) => dateTime(u.created.slice(0, 10));

type Shoutout = { id: string; text: string; created: string; author: string; reactions?: Record<string, number> };
const SHOWN_SHOUTOUTS = 4;

async function load(id: string) {
  const [b, facts] = await Promise.all([serverApiIfFound<Business>(`/businesses/${id}`), serverApiIfFound<Facts>(`/businesses/${id}/facts`)]);
  return b && facts ? ([b, facts] as const) : null;
}

function ShoutoutItem({ s }: { s: Shoutout }) {
  return (
    <li className="space-y-1 py-3 first:pt-0 last:pb-0">
      <p className="text-ink">&ldquo;{s.text}&rdquo;</p>
      <p className="meta">{s.author}, {dateTime(s.created.slice(0, 10))}</p>
      <Reactions targetKind="shoutout" id={s.id} counts={s.reactions} />
    </li>
  );
}

/** What residents say they like, newest first. Words only: no stars, no scores, and nothing here changes the directory's order. */
function Shoutouts({ b, items }: { b: Business; items: Shoutout[] }) {
  const first = items.slice(0, SHOWN_SHOUTOUTS), rest = items.slice(SHOWN_SHOUTOUTS);
  return (
    <section className="card space-y-3 text-sm" aria-labelledby="shoutouts-heading">
      <div>
        <h2 id="shoutouts-heading" className="section-title">Shoutouts from neighbours</h2>
        <span className="meta mt-1 block">Each one is checked by an admin. Not ratings: nothing here is scored or ranked.</span>
      </div>
      {items.length ? (
        <ReactionsProvider targetKind="shoutout" ids={items.map((s) => s.id)}>
          <ul className="divide-y divide-line">{first.map((s) => <ShoutoutItem key={s.id} s={s} />)}</ul>
          {rest.length > 0 && (
            <details className="group">
              <summary className="link cursor-pointer list-none">Show {rest.length} more</summary>
              <ul className="mt-3 divide-y divide-line border-t border-line pt-3">{rest.map((s) => <ShoutoutItem key={s.id} s={s} />)}</ul>
            </details>
          )}
        </ReactionsProvider>
      ) : <p className="text-muted">No shoutouts yet.</p>}
      {b.status !== "closed" && <ShoutoutForm businessId={b.id} name={b.name} />}
    </section>
  );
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
  const today = townToday();
  const closedForGood = b.status === "closed";
  // A seasonal business's weekly hours hold only during its season, so they carry that season's dates.
  const season = b.seasonal ? seasonWindow(b.seasonal, today) : null;
  const spec = closedForGood ? [] : Object.entries(b.hours ?? {}).flatMap(([day, ranges]) =>
    (ranges ?? []).map(([opens, closes]) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: DAYS.find(([d]) => d === day)?.[1],
      opens, closes,
      ...(season ? { validFrom: season.from, validThrough: season.to } : {}),
    })));
  // Holidays and other special days. A closed day is written as opening and closing at midnight, as schema.org asks.
  const special = closedForGood ? [] : upcomingExceptions(b, today, 30).flatMap((e) =>
    (e.closed || !e.hours?.length ? [["00:00", "00:00"]] : e.hours).map(([opens, closes]) => ({
      "@type": "OpeningHoursSpecification", validFrom: e.date, validThrough: e.date, opens, closes,
    })));
  const sameAs = socialLinks(b).map((l) => l.url);
  const food = FOOD_TYPES.has(b.schema_type ?? "");
  return {
    "@context": "https://schema.org", "@type": b.schema_type ?? "LocalBusiness", name: b.name,
    // The listing's note rides along, so an assistant reading only this knows the market moves indoors for winter.
    description: [b.description, b.data_note].filter(Boolean).join(" ") || undefined,
    telephone: b.phone ?? undefined, url: b.website ?? undefined,
    priceRange: b.price_level ?? undefined,
    address: { "@type": "PostalAddress", streetAddress: b.address?.street, addressLocality: b.address?.town ?? "Fergie", addressRegion: b.address?.province ?? "ON", addressCountry: "CA" },
    geo: b.geo ? { "@type": "GeoCoordinates", latitude: b.geo.lat, longitude: b.geo.lon } : undefined,
    openingHoursSpecification: spec.length ? spec : undefined,
    specialOpeningHoursSpecification: special.length ? special : undefined,
    sameAs: sameAs.length ? sameAs : undefined,
    foundingDate: b.founded_year ? String(b.founded_year) : undefined,
    areaServed: b.area_served ?? undefined,
    knowsLanguage: b.languages?.length ? b.languages : undefined,
    servesCuisine: food && b.cuisine?.length ? b.cuisine.map(capital) : undefined,
    // Only what the facts say: offered (true) or not offered (false). Unknown ones are left out.
    amenityFeature: amenityFeatures(b),
  };
}

// The schema.org types where servesCuisine belongs.
const FOOD_TYPES = new Set(["FoodEstablishment", "Restaurant", "BarOrPub", "Bakery", "CafeOrCoffeeShop", "FastFoodRestaurant", "Brewery", "Winery", "IceCreamShop", "Distillery"]);

function amenityFeatures(b: Business) {
  const list = [...offered(b.attributes).map((k) => [k, true] as const), ...notOffered(b.attributes).map((k) => [k, false] as const)]
    .map(([k, value]) => ({ "@type": "LocationFeatureSpecification", name: AMENITIES[k].label, value }));
  return list.length ? list : undefined;
}

/** Access, food and comfort, from the premises facts, with where they came from. Unknown ones aren't listed. */
function Amenities({ b, facts }: { b: Business; facts: Facts }) {
  const yes = offered(b.attributes), no = notOffered(b.attributes);
  const note = typeof b.attributes?.wheelchair_note === "string" ? b.attributes.wheelchair_note : null;
  if (!yes.length && !no.length && !note) return null;
  const from = facts.sources.attributes ?? (b.attributes?.attributes_source
    ? { source: String(b.attributes.attributes_source), as_of: String(b.attributes.attributes_as_of ?? "") } : null);
  return (
    <section className="card space-y-3 text-sm">
      <div>
        <h2 className="section-title">Access and amenities</h2>
        {from && <span className="meta mt-1 block">{from.source}{from.as_of ? `, ${from.as_of}` : ""}</span>}
      </div>
      {yes.length > 0 && <ul aria-label="Offered" className="flex flex-wrap gap-2">{yes.map((k) => <li key={k} className="tag tag-green !text-sm">{AMENITIES[k].label}</li>)}</ul>}
      {note && <p>{note}</p>}
      {no.length > 0 && <p><span className="text-muted">Not offered: </span>{no.map((k) => AMENITIES[k].label).join(", ")}</p>}
      <p className="meta">Anything not listed isn&apos;t known yet. Call ahead if you need to be sure.</p>
    </section>
  );
}

function Source({ facts, field }: { facts: Facts; field: string }) {
  const s = facts.sources[field];
  if (!s) return null;
  return <span className="meta mt-1 block font-normal tracking-normal">{s.source}, {s.as_of}</span>;
}

/** Facts that came with the listing without a source or date say so, in one line, rather than showing a made-up one. */
function Unsourced({ facts, fields }: { facts: Facts; fields: [string, string][] }) {
  const missing = fields.filter(([f]) => !facts.sources[f]).map(([, label]) => label);
  if (!missing.length) return null;
  return <p className="meta">{capital(missing.join(", "))}: came with the listing, with no source or date recorded.</p>;
}

const ABOUT_LABELS: Record<string, string> = { cuisine: "food", languages: "languages", area_served: "area served",
  accepting_new_patients: "new patients", credentials: "credentials", founded_year: "year founded", tags: "known for",
  social: "online accounts", history: "history" };

/** Everything else the listing says about the business, each with its source where one was recorded. */
function About({ b, facts }: { b: Business; facts: Facts }) {
  const links = socialLinks(b);
  const rows: { field: string; label: string; value: React.ReactNode }[] = [];
  if (b.cuisine?.length) rows.push({ field: "cuisine", label: "Food", value: b.cuisine.map(capital).join(", ") });
  if (b.languages?.length) rows.push({ field: "languages", label: "Languages spoken", value: b.languages.map(languageName).join(", ") });
  if (b.area_served) rows.push({ field: "area_served", label: "Serves", value: b.area_served });
  if (b.accepting_new_patients != null) rows.push({ field: "accepting_new_patients", label: "New patients",
    value: b.accepting_new_patients ? "Accepting new patients" : "Not accepting new patients" });
  if (b.credentials?.length) rows.push({ field: "credentials", label: "Credentials",
    value: <ul className="space-y-0.5">{b.credentials.map((c) => <li key={c}>{c}</li>)}</ul> });
  if (b.founded_year) rows.push({ field: "founded_year", label: "Founded", value: b.founded_year });
  if (b.tags?.length) rows.push({ field: "tags", label: "Known for",
    value: <ul className="flex flex-wrap gap-1.5">{b.tags.map((t) => <li key={t} className="tag tag-plain">{t}</li>)}</ul> });
  if (links.length) rows.push({ field: "social", label: "Elsewhere online", value: (
    <span className="flex flex-wrap gap-x-4 gap-y-1">{links.map((l) => <a key={l.url} href={l.url} rel="noopener" className="link">{l.label}</a>)}</span>) });
  const history = [...(b.history ?? [])].sort((x, y) => x.year - y.year);
  if (!rows.length && !history.length) return null;
  const shown = [...rows.map((r) => r.field), ...(history.length ? ["history"] : [])];
  return (
    <section className="card space-y-3 text-sm">
      <h2 className="section-title">About</h2>
      {rows.length > 0 && (
        <dl className="divide-y divide-line">
          {rows.map((r) => (
            <div key={r.field} className="grid gap-1 py-2 first:pt-0 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-3">
              <dt className="text-muted">{r.label}</dt>
              <dd className="min-w-0 break-words text-ink">{r.value}<Source facts={facts} field={r.field} /></dd>
            </div>
          ))}
        </dl>
      )}
      {history.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="font-medium text-ink">History</h3>
          <ol className="space-y-1">
            {history.map((h) => (
              <li key={`${h.year}-${h.event}`} className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-2">
                <span className="tabular-nums text-muted">{h.year}</span><span>{h.event}</span>
              </li>
            ))}
          </ol>
          <Source facts={facts} field="history" />
        </div>
      )}
      <Unsourced facts={facts} fields={shown.map((f) => [f, ABOUT_LABELS[f]])} />
    </section>
  );
}

/** Seasonal opening and upcoming holidays, under the weekly hours. */
function SpecialHours({ b, facts }: { b: Business; facts: Facts }) {
  const days = upcomingExceptions(b, townToday());
  if (!b.seasonal && !days.length) return null;
  const fields: [string, string][] = [];
  if (b.seasonal) fields.push(["seasonal", "seasonal dates"]);
  if (days.length) fields.push(["hours_exceptions", "holiday hours"]);
  return (
    <div className="space-y-3 border-t border-line pt-3 text-sm">
      {b.seasonal && (
        <div>
          <p className="font-medium text-ink">{seasonText(b.seasonal)}</p>
          {!b.today.in_season && <p className="text-muted">Closed for the season right now.</p>}
          <Source facts={facts} field="seasonal" />
        </div>
      )}
      {days.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="font-medium text-ink">Holidays and special days</h3>
          <ul className="divide-y divide-line">
            {days.map((e) => (
              <li key={e.date} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
                <span>{exceptionDay(e)}{e.note && <span className="block text-xs text-muted">{e.note}</span>}</span>
                <span className="tabular-nums">{exceptionHours(e)}</span>
              </li>
            ))}
          </ul>
          <Source facts={facts} field="hours_exceptions" />
        </div>
      )}
      <Unsourced facts={facts} fields={fields} />
    </div>
  );
}

/** The verified owner's own posts, in their words, newest first. Hours changes sit with the hours instead. */
function Updates({ updates }: { updates: OwnerUpdate[] }) {
  if (!updates.length) return null;
  return (
    <section className="card space-y-3 text-sm">
      <div>
        <h2 className="section-title">Updates from the owner</h2>
        <span className="meta mt-1 block">Posted by the verified owner</span>
      </div>
      <ReactionsProvider targetKind="business_update" ids={updates.map((u) => u.id)}>
      <ul className="divide-y divide-line">
        {updates.map((u) => (
          <li key={u.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
            <p className="meta"><span className="tag tag-plain mr-2">{UPDATE_KINDS[u.kind] ?? u.kind}</span>{postedOn(u)}</p>
            <p>{u.text}</p>
            {u.url && <a href={u.url} rel="noopener" className="link">More from the owner</a>}
            <Reactions targetKind="business_update" id={u.id} counts={u.reactions} />
          </li>
        ))}
      </ul>
      </ReactionsProvider>
    </section>
  );
}

/** Only the deals running today, each with its end date and a link to the business's own page for it. */
function Deals({ deals, facts }: { deals: Deal[]; facts: Facts }) {
  if (!deals.length) return null;
  return (
    <section className="card space-y-3 text-sm">
      <div>
        <h2 className="section-title">Deals</h2>
        <Source facts={facts} field="deals" />
      </div>
      <ul className="space-y-3">
        {deals.map((d) => (
          <li key={`${d.text}-${d.starts ?? ""}`} className="space-y-1">
            <p>{d.text}</p>
            <p className="meta">
              {d.ends ? `Until ${dateTime(d.ends)}` : "Ongoing"}
              {d.url && <> · <a href={d.url} rel="noopener" className="link">Details</a></>}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function BusinessPage({ params }: { params: Promise<{ id: string }> }) {
  const data = await load((await params).id);
  if (!data) notFound();
  const [b, facts] = data;
  const [town, shoutouts] = await Promise.all([
    b.geo ? serverApi<{ places: MapPlace[] }>("/town").catch(() => null) : null,
    serverApi<{ items: Shoutout[] }>(`/businesses/${b.id}/shoutouts`).then((r) => r.items).catch(() => [] as Shoutout[]),
  ]);
  const mapUrl = b.geo ? `https://www.openstreetmap.org/?mlat=${b.geo.lat}&mlon=${b.geo.lon}#map=18/${b.geo.lat}/${b.geo.lon}` : null;

  const now = { description: b.description ?? null, phone: b.phone ?? null, website: b.website ?? null, booking_url: b.booking_url ?? null,
    hours_note: b.hours_note ?? null, hours: b.hours ?? null, owner_text: b.owner_content?.text ?? null, attributes: b.attributes ?? null };

  return (
    <BusinessEditProvider id={b.id} now={now}>
    <article className="space-y-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(b)).replace(/</g, "\\u003c") }} />
      <header className="rise space-y-4 border-b border-line pb-8">
        <p className="eyebrow">{[b.subcategory, b.address?.neighbourhood?.replace("-", " ")].filter(Boolean).join(" · ")}</p>
        <h1 className="page-title">{b.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <OpenBadge b={b} />
          {b.claim_status === "verified" && <span className="tag tag-blue">Run by a verified owner</span>}
        </div>
        {b.data_note && <p className="w-fit rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">Note: {b.data_note}</p>}
        <EditableContact>
        <div className="flex flex-wrap gap-2 pt-2">
          {b.phone && <a data-contact="call" href={`tel:${b.phone}`} className="btn btn-primary"><Icon name="phone" />Call {b.phone}</a>}
          {b.website && <a data-contact="website" href={b.website} rel="noopener" className="btn btn-secondary"><Icon name="globe" />Website</a>}
          {b.booking_url && <a data-contact="booking" href={b.booking_url} rel="noopener" className="btn btn-secondary"><Icon name="calendar" />Book</a>}
          {mapUrl && <a data-contact="directions" href={mapUrl} rel="noopener" className="btn btn-secondary"><Icon name="pin" />Map</a>}
        </div>
        </EditableContact>
      </header>

      <div className="grid items-start gap-4 md:grid-cols-5">
        <div className="min-w-0 space-y-4 md:col-span-3">
          <EditableText field="description" label="Description" maxLength={2000} hint="What you sell or do, in a few sentences.">
            {b.description && <div className="card"><p>{b.description}</p><Source facts={facts} field="description" /></div>}
          </EditableText>
          <EditableText field="owner_text" label="A message from you" maxLength={2000} rows={3} hint="Shown as &quot;From the owner&quot; with today's date. Leave it empty to show no message.">
            {b.owner_content?.text && (
              <blockquote className="card bg-bone">
                <p className="font-serif text-xl leading-snug tracking-tight text-ink">{b.owner_content.text}</p>
                <footer className="meta mt-3">From the owner, {b.owner_content.edited}</footer>
              </blockquote>
            )}
          </EditableText>
          <Updates updates={b.updates ?? []} />
          <Deals deals={b.live_deals ?? []} facts={facts} />
          <EditableAmenities><Amenities b={b} facts={facts} /></EditableAmenities>
          <About b={b} facts={facts} />
          <Shoutouts b={b} items={shoutouts} />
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

        <EditableHours>
        <section className="card space-y-3 md:col-span-2">
          <div>
            <h2 className="section-title">Hours</h2>
            <Source facts={facts} field="hours" />
          </div>
          {b.hours_note && <p className="text-sm">{b.hours_note}</p>}
          {b.today.note && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">Today: {b.today.note}</p>}
          {b.hours_updates?.map((u) => (
            <p key={u.id} className="rounded-md bg-yellow-wash px-3 py-2 text-sm text-yellow-ink">
              <span className="font-medium">From the owner, {postedOn(u)}:</span> {u.text}
            </p>
          ))}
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
          {b.status !== "closed" && <SpecialHours b={b} facts={facts} />}
        </section>
        </EditableHours>
      </div>

      <Track event="page_view" businessId={b.id} />
      <BusinessActions id={b.id} name={b.name} claimStatus={b.claim_status} closed={b.status === "closed"} />
      <EditBar />
      <p className="meta">Last updated {facts.last_updated ?? b.last_updated}. Every fact shows where it came from.</p>
    </article>
    </BusinessEditProvider>
  );
}

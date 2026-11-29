import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BusinessActions } from "@/components/BusinessActions";
import { BusinessEditProvider, EditableAmenities, EditableContact, EditableHours, EditableText, EditBar } from "@/components/BusinessEdit";
import { Icon } from "@/components/Icon";
import { AMENITIES, notOffered, offered } from "@/lib/amenities";
import { Reactions, ReactionsProvider } from "@/components/Reactions";
import { ShoutoutForm } from "@/components/ShoutoutForm";
import { Track } from "@/components/Track";
import { TownMap } from "@/components/TownMap";
import { VisitPanel } from "@/components/VisitPanel";
import { clockRangeList, daysAway } from "@/lib/clock";
import { capital, exceptionDay, languageName, seasonText, seasonWindow, socialLinks, upcomingExceptions } from "@/lib/businessFacts";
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

/** Each group of amenities has a colour and a drawing. Its name and every item are always written. */
const GROUP_LOOKS: Record<string, { tone: string; icon: React.ComponentProps<typeof Icon>["name"] }> = {
  Access: { tone: "know-access", icon: "wheelchair" }, Food: { tone: "know-food", icon: "cutlery" },
  Comfort: { tone: "know-comfort", icon: "chair" }, Service: { tone: "know-service", icon: "bag" },
};

function KnowBox({ tone, icon, title, children }: { tone: string; icon: React.ComponentProps<typeof Icon>["name"]; title: string; children: React.ReactNode }) {
  return (
    <div className={`${tone} space-y-2 rounded-lg bg-[var(--kind-wash)] p-3`}>
      <h3 className="flex items-center gap-2 font-semibold text-[var(--kind-ink)]"><Icon name={icon} size={18} />{title}</h3>
      {children}
    </div>
  );
}

const ITEM = "rounded-md border border-line bg-surface px-2.5 py-1 text-ink";

/** Access, food, comfort and ways to pay, from the premises facts, with where they came from. Unknown ones aren't listed. */
function GoodToKnow({ b, facts }: { b: Business; facts: Facts }) {
  const yes = offered(b.attributes), no = notOffered(b.attributes);
  const note = typeof b.attributes?.wheelchair_note === "string" ? b.attributes.wheelchair_note : null;
  const premises = yes.length > 0 || no.length > 0 || !!note;
  if (!premises && !b.payment?.length) return null;
  const from = facts.sources.attributes ?? (b.attributes?.attributes_source
    ? { source: String(b.attributes.attributes_source), as_of: String(b.attributes.attributes_as_of ?? "") } : null);
  // The access note belongs with Access, even when nothing in that group is offered.
  const groups = Object.keys(GROUP_LOOKS).filter((g) => yes.some((k) => AMENITIES[k].group === g) || (g === "Access" && note));
  return (
    <section className="card space-y-3 text-sm" aria-labelledby="good-to-know">
      <h2 id="good-to-know" className="section-title">Good to know</h2>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        {groups.map((g) => (
          <KnowBox key={g} tone={GROUP_LOOKS[g].tone} icon={GROUP_LOOKS[g].icon} title={g}>
            <ul aria-label={`${g} offered`} className="flex flex-wrap gap-1.5">
              {yes.filter((k) => AMENITIES[k].group === g).map((k) => <li key={k} className={ITEM}>{AMENITIES[k].label}</li>)}
            </ul>
            {g === "Access" && note && <p className="text-ink">{note}</p>}
          </KnowBox>
        ))}
        {!!b.payment?.length && (
          <KnowBox tone="know-pay" icon="card" title="Pays with">
            <ul aria-label="Ways to pay" className="flex flex-wrap gap-1.5">{b.payment.map((p) => <li key={p} className={ITEM}>{capital(p)}</li>)}</ul>
          </KnowBox>
        )}
      </div>
      {no.length > 0 && (
        // Grey, not red: it's a plain fact, not a warning.
        <div className="space-y-1.5">
          <h3 className="font-medium text-muted">Not offered</h3>
          <ul aria-label="Not offered" className="flex flex-wrap gap-x-4 gap-y-1 text-muted">
            {no.map((k) => <li key={k} className="flex items-center gap-1"><Icon name="cross" size={12} />{AMENITIES[k].label}</li>)}
          </ul>
        </div>
      )}
      {premises && <p className="text-xs text-muted">Anything not listed isn&apos;t known yet. Call ahead if you need to be sure.</p>}
      {premises && from && <span className="block text-xs text-muted">Access and amenities: {from.source}{from.as_of ? ` · ${dateTime(from.as_of)}` : ""}</span>}
    </section>
  );
}

function Source({ facts, field }: { facts: Facts; field: string }) {
  const s = facts.sources[field];
  if (!s) return null;
  return <span className="mt-1 block font-sans text-xs font-normal normal-case tracking-normal text-muted">{capital(s.source)} · {dateTime(s.as_of)}</span>;
}

/** Facts that came with the listing without a source or date say so, in one line, rather than showing a made-up one. */
function Unsourced({ facts, fields }: { facts: Facts; fields: [string, string][] }) {
  const missing = fields.filter(([f]) => !facts.sources[f]).map(([, label]) => label);
  if (!missing.length) return null;
  return <p className="text-xs text-muted">No source or date recorded for: {missing.join(", ")}.</p>;
}

const ABOUT_LABELS: Record<string, string> = { cuisine: "food", languages: "languages", area_served: "area served",
  accepting_new_patients: "new patients", credentials: "credentials", founded_year: "year founded", tags: "known for",
  social: "online accounts", history: "history" };

/** Everything else the listing says about the business, each with its source where one was recorded. */
function QuickFacts({ b, facts }: { b: Business; facts: Facts }) {
  const links = socialLinks(b);
  const rows: { field: string; label: string; value: React.ReactNode }[] = [];
  // A word the page heading already says, such as "Bakery" on a bakery, isn't said again.
  const heading = b.subcategory?.toLowerCase();
  const unsaid = (words?: string[] | null) => (words ?? []).filter((w) => capital(w).toLowerCase() !== heading);
  const cuisine = unsaid(b.cuisine), tags = unsaid(b.tags);
  if (cuisine.length) rows.push({ field: "cuisine", label: "Food", value: cuisine.map(capital).join(", ") });
  if (b.languages?.length) rows.push({ field: "languages", label: "Languages spoken", value: b.languages.map(languageName).join(", ") });
  if (b.area_served) rows.push({ field: "area_served", label: "Serves", value: b.area_served });
  if (b.accepting_new_patients != null) rows.push({ field: "accepting_new_patients", label: "New patients",
    value: b.accepting_new_patients ? "Accepting new patients" : "Not accepting new patients" });
  if (b.credentials?.length) rows.push({ field: "credentials", label: "Credentials",
    value: <ul className="space-y-0.5">{b.credentials.map((c) => <li key={c}>{c}</li>)}</ul> });
  if (b.founded_year) rows.push({ field: "founded_year", label: "Founded", value: b.founded_year });
  if (tags.length) rows.push({ field: "tags", label: "Known for",
    value: <ul className="flex flex-wrap gap-1.5">{tags.map((t) => <li key={t} className="tag tag-plain">{t}</li>)}</ul> });
  if (links.length) rows.push({ field: "social", label: "Elsewhere online", value: (
    <span className="flex flex-wrap gap-x-4 gap-y-1">{links.map((l) => <a key={l.url} href={l.url} rel="noopener" className="link">{l.label}</a>)}</span>) });
  const history = [...(b.history ?? [])].sort((x, y) => x.year - y.year);
  if (!rows.length && !history.length) return null;
  const shown = [...rows.map((r) => r.field), ...(history.length ? ["history"] : [])];
  return (
    <section className="card space-y-3 text-sm" aria-labelledby="quick-facts">
      <h2 id="quick-facts" className="section-title">Quick facts</h2>
      {rows.length > 0 && (
        <dl className="divide-y divide-line">
          {rows.map((r) => (
            <div key={r.field} className="space-y-0.5 py-2 first:pt-0">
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
                <span className="tabular-nums">{e.closed || !e.hours?.length ? "Closed" : <Ranges ranges={e.hours} />}</span>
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

/** Each type of update has a colour and a drawing, beside its name in words. */
const UPDATE_LOOKS: Record<string, { tone: string; icon: React.ComponentProps<typeof Icon>["name"] }> = {
  new_in: { tone: "update-new", icon: "plus" }, announcement: { tone: "update-announcement", icon: "megaphone" },
  hiring: { tone: "update-hiring", icon: "people" }, event: { tone: "update-event", icon: "calendar" },
};
const OTHER_UPDATE = { tone: "update-other", icon: "arrow" as const };

function UpdateItem({ u, latest = false }: { u: OwnerUpdate; latest?: boolean }) {
  const look = UPDATE_LOOKS[u.kind] ?? OTHER_UPDATE;
  return (
    <li className={`${look.tone} space-y-1.5 rounded-r-lg border-l-4 border-[var(--kind-ink)] pl-4 pr-3 ${latest ? "bg-[var(--kind-wash)] py-3" : "py-1"}`}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--kind-ink)]">
          <Icon name={look.icon} size={15} />{UPDATE_KINDS[u.kind] ?? u.kind}
        </span>
        <span className="text-sm text-body">{postedOn(u)}</span>
      </p>
      <p className={latest ? "text-lg font-medium leading-snug text-ink" : "text-base text-ink"}>{u.text}</p>
      {u.url && <a href={u.url} rel="noopener" className="link">More from the owner</a>}
      {/* An owner looking at their own update sees the totals as a small label, not as buttons. */}
      <div className="[&>p]:inline-block [&>p]:rounded-full [&>p]:border [&>p]:border-line [&>p]:bg-surface [&>p]:px-2.5">
        <Reactions targetKind="business_update" id={u.id} counts={u.reactions} />
      </div>
    </li>
  );
}

/** The verified owner's own posts, in their words, newest first. Hours changes sit with the hours instead. */
function Updates({ updates }: { updates: OwnerUpdate[] }) {
  if (!updates.length) return null;
  const [latest, ...older] = updates;
  return (
    <section className="card space-y-3 text-sm" aria-labelledby="whats-new">
      <div>
        <h2 id="whats-new" className="section-title">What&apos;s new</h2>
        <span className="mt-1 block text-xs text-muted">Posted by the verified owner</span>
      </div>
      <ReactionsProvider targetKind="business_update" ids={updates.map((u) => u.id)}>
        <ul><UpdateItem u={latest} latest /></ul>
        {older.length > 0 && (
          <details className="group">
            <summary className="chip cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">Show {older.length} more</span><span className="hidden group-open:inline">Hide older updates</span>
              <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-180">▾</span>
            </summary>
            <ul className="mt-3 space-y-4">{older.map((u) => <UpdateItem key={u.id} u={u} />)}</ul>
          </details>
        )}
      </ReactionsProvider>
    </section>
  );
}

/** Only the deals running today, each with its end date and a link to the business's own page for it. */
function Offers({ deals, facts }: { deals: Deal[]; facts: Facts }) {
  return (
    <section aria-labelledby="offers" className="offer-panel space-y-3 rounded-xl border-2 border-[var(--kind-ink)] bg-[var(--kind-wash)] p-5 sm:p-6">
      <h2 id="offers" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[var(--kind-ink)]">
        <Icon name="ticket" size={18} />{deals.length === 1 ? "Current offer" : "Current offers"}
      </h2>
      <ul className="space-y-3">
        {deals.map((d) => (
          <li key={`${d.text}-${d.starts ?? ""}`} className="space-y-1">
            <p className="font-serif text-2xl leading-snug tracking-tight text-ink">{d.text}</p>
            <p className="text-sm text-body">
              {d.ends ? `Until ${dateTime(d.ends)}` : "Ongoing"}
              {d.url && <> · <a href={d.url} rel="noopener" className="link">Details</a></>}
            </p>
          </li>
        ))}
      </ul>
      <Source facts={facts} field="deals" />
    </section>
  );
}

/** Opening times, each range kept whole: on a narrow card a range never splits across two lines. */
function Ranges({ ranges }: { ranges: string[][] }) {
  return <>{clockRangeList(ranges).map((r, i) => <span key={r}>{i > 0 && ", "}<span className="whitespace-nowrap">{r}</span></span>)}</>;
}

export default async function BusinessPage({ params }: { params: Promise<{ id: string }> }) {
  const data = await load((await params).id);
  if (!data) notFound();
  const [b, facts] = data;
  const [town, shoutouts] = await Promise.all([
    b.geo ? serverApi<{ places: MapPlace[] }>("/town").catch(() => null) : null,
    serverApi<{ items: Shoutout[] }>(`/businesses/${b.id}/shoutouts`).then((r) => r.items).catch(() => [] as Shoutout[]),
  ]);
  const today = townToday();
  const deals = b.status === "closed" ? [] : b.live_deals ?? [];
  // Calling leads only when someone's likely to answer, or when we can't say whether they're open.
  const callFirst = b.status !== "closed" && b.open_now !== false;
  // The day the weekly table should point to. A special day has its own hours, so the table isn't marked for it.
  const nextDay = b.visit?.opens?.slice(0, 10);
  const nextWeekday = nextDay && daysAway(today, nextDay) > 0 && daysAway(today, nextDay) < 7 && !b.hours_exceptions?.some((e) => e.date === nextDay)
    ? DAYS[(new Date(`${nextDay}T12:00:00Z`).getUTCDay() + 6) % 7][0] : null;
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
        {b.claim_status === "verified" && <p><span className="tag tag-blue">Run by a verified owner</span></p>}
        {b.data_note && <p className="w-fit rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">Note: {b.data_note}</p>}
      </header>

      <div className="grid items-start gap-4 md:grid-cols-5">
        <div className={`min-w-0 ${deals.length ? "md:col-span-3" : "md:col-span-5"}`}>
          <VisitPanel b={b} today={today}>
            <EditableContact>
              <div className="flex flex-wrap gap-2">
                {b.phone && <a data-contact="call" href={`tel:${b.phone}`} className={`btn ${callFirst ? "btn-primary" : "btn-secondary"}`}><Icon name="phone" />Call {b.phone}</a>}
                {mapUrl && <a data-contact="directions" href={mapUrl} rel="noopener" className="btn btn-secondary"><Icon name="pin" />Map</a>}
                {b.website && <a data-contact="website" href={b.website} rel="noopener" className="btn btn-secondary"><Icon name="globe" />Website</a>}
                {b.booking_url && <a data-contact="booking" href={b.booking_url} rel="noopener" className="btn btn-secondary"><Icon name="calendar" />Book</a>}
              </div>
            </EditableContact>
          </VisitPanel>
        </div>
        {deals.length > 0 && <div className="min-w-0 md:col-span-2"><Offers deals={deals} facts={facts} /></div>}
      </div>

      {/* On a wide screen the reading is on the left and the practical things on the right, so neither column
          runs on alone. On a phone the columns dissolve into one list, and the order numbers put hours first. */}
      <div className="flex flex-col gap-4 md:grid md:grid-cols-5 md:items-start">
        <div className="contents md:order-last md:col-span-2 md:block md:min-w-0 md:space-y-4">
          <div id="hours" className="order-1 min-w-0 scroll-mt-36">
            <EditableHours>
            <section className="card space-y-3">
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
              <caption className="sr-only">Usual weekly hours</caption>
              <tbody className="divide-y divide-line">
                {DAYS.map(([d, label]) => {
                  const mark = d === b.today.day ? "Today" : d === nextWeekday ? "Opens next" : null;
                  return (
                    <tr key={d} className={d === b.today.day ? "bg-bone font-semibold text-ink" : d === nextWeekday ? "font-semibold text-ink" : ""}>
                      <th scope="row" className="px-1.5 py-2 text-left font-[inherit] sm:px-2">
                        {label}{mark && <span className={`tag mt-1 !flex w-fit sm:mt-0 sm:ml-2 sm:!inline-flex ${mark === "Today" ? "tag-plain !bg-surface" : "tag-green"}`}>{mark}</span>}
                      </th>
                      <td className="px-1.5 py-2 text-right sm:px-2">{b.hours?.[d]?.length ? <Ranges ranges={b.hours[d]} /> : "Closed"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <p className="text-sm text-muted">Hours not known.</p>}
          {b.status !== "closed" && <SpecialHours b={b} facts={facts} />}
        </section>
        </EditableHours>
          </div>
          <div className="order-5 min-w-0">
            <section className="card space-y-2 text-sm">
              <h2 className="section-title">Location</h2>
              <p>{b.address?.street}, Fergie</p>
              <Source facts={facts} field="address" />
              {b.geo && (
                <div className="space-y-3 pt-2">
                  <p className="font-medium text-ink">{fromSquare(b.geo)}</p>
                  <TownMap single businesses={[b]} places={town?.places ?? []} />
                  <Link href={`/directory?view=map&focus=${b.id}`} className="btn btn-secondary">See it on the town map</Link>
                </div>
              )}
            </section>
          </div>
          <div className="order-6 min-w-0 empty:hidden"><QuickFacts b={b} facts={facts} /></div>
        </div>

        <div className="contents md:col-span-3 md:block md:min-w-0 md:space-y-4">
          <section className="card order-2 min-w-0 space-y-4" aria-labelledby="about">
            <h2 id="about" className="section-title">About</h2>
            <EditableText field="description" label="Description" maxLength={2000} hint="What you sell or do, in a few sentences.">
              {b.description && <div><p>{b.description}</p><Source facts={facts} field="description" /></div>}
            </EditableText>
            <EditableText field="owner_text" label="A message from you" maxLength={2000} rows={3} hint="Shown as &quot;From the owner&quot; with today's date. Leave it empty to show no message.">
              {b.owner_content?.text && (
                <blockquote className="space-y-1 border-l-4 border-edge pl-4">
                  <p className="text-sm font-semibold text-ink">From the owner</p>
                  <p className="text-sm">{b.owner_content.text}</p>
                  {b.owner_content.edited && <footer className="text-xs text-muted">{dateTime(b.owner_content.edited)}</footer>}
                </blockquote>
              )}
            </EditableText>
          </section>
          <div className="order-3 min-w-0 empty:hidden"><Updates updates={b.updates ?? []} /></div>
          <div className="order-4 min-w-0 empty:hidden"><EditableAmenities><GoodToKnow b={b} facts={facts} /></EditableAmenities></div>
          <div className="order-7 min-w-0"><Shoutouts b={b} items={shoutouts} /></div>
        </div>
      </div>

      <Track event="page_view" businessId={b.id} />
      <BusinessActions id={b.id} name={b.name} claimStatus={b.claim_status} closed={b.status === "closed"} />
      <EditBar />
      <p className="meta">Last updated {facts.last_updated ?? b.last_updated}. Every fact shows where it came from.</p>
    </article>
    </BusinessEditProvider>
  );
}

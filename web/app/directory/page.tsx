import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AMENITIES } from "@/lib/amenities";
import { serverApi } from "@/lib/api";
import type { Business, Category } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { AddBusinessButton } from "@/components/AddBusinessButton";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { HOURS_LABEL, HoursIcon, hoursGroup, OpenBadge, type HoursGroup } from "@/components/OpenBadge";
import { Track } from "@/components/Track";
import { SearchBox } from "@/components/SearchBox";
import { TownMap } from "@/components/TownMap";
import type { MapPlace } from "@/lib/geo";
import { pageMeta } from "@/lib/site";

const META = pageMeta({ title: "Directory", description: "Every business in Fergie: search, browse, see who's open.", path: "/directory" });

// Each filter and order makes a new address, and a fresh visit gets a new random order, so a crawler following the
// filter links never runs out of pages, and each one costs the API a full search. Only the plain directory is for
// search engines; every business is still reached from it and from the sitemap.
export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }): Promise<Metadata> {
  const sp = await searchParams;
  return Object.keys(sp).length ? { ...META, robots: { index: false, follow: true } } : META;
}

type Search = { q?: string; category?: string; open?: string; amenity?: string; view?: string; focus?: string; page?: string; seed?: string };
const PER_PAGE = 12;
const MOST_AT_ONCE = 100;
const GROUPS: HoursGroup[] = ["open", "unlisted", "closed", "gone"];
type Found = { total: number; items: Business[]; groups?: Record<HoursGroup, number>; amenity_counts?: Record<string, number> };
const AMENITY_GROUPS = ["Access", "Food", "Comfort", "Service"];

function Cards({ items, title: Title }: { items: Business[]; title: "h2" | "h3" }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {items.map((b, i) => (
        <li key={b.id} className={`card card-hover kind-card hours-${hoursGroup(b)} rise flex flex-col items-start gap-2`} style={{ "--index": Math.min(i, 6) } as React.CSSProperties}>
          <Title className="card-title"><Link href={`/businesses/${b.id}`} className="card-link">{b.name}</Link></Title>
          <p className="meta capitalize">{[b.subcategory, b.address?.neighbourhood?.replace("-", " ")].filter(Boolean).join(" · ")}</p>
          <p className="line-clamp-2 flex-1 text-sm">{b.description}</p>
          <OpenBadge b={b} />
        </li>
      ))}
    </ul>
  );
}

export default async function Directory({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  if (sp.q) qs.set("q", sp.q);
  if (sp.category) qs.set("category", sp.category);
  if (sp.open) qs.set("open", "true");
  // Access and amenity options, kept in the address as one comma-separated list. Unknown ones are dropped.
  const chosen = (sp.amenity ?? "").split(",").filter((k, i, all) => k in AMENITIES && all.indexOf(k) === i);
  chosen.forEach((k) => qs.append("amenity", k));
  const onMap = sp.view === "map";
  // A fresh visit to the directory gets a new random order, so no business always sits at the top.
  // The order's seed travels in the page and filter links, so page 2 carries on from page 1.
  const seed = /^\d{1,9}$/.test(sp.seed ?? "") ? sp.seed! : String(Math.floor(Math.random() * 1e9));
  // Browsing shows everything, grouped by hours, with all but the open ones folded away. A search is a
  // list in order of best match, a page at a time. The map draws every result.
  const searching = !!sp.q?.trim();
  const paged = !onMap && searching;
  const page = paged ? Math.max(1, Math.floor(Number(sp.page)) || 1) : 1;
  const filters = qs.toString();
  qs.set("order", "shuffle");
  qs.set("seed", seed);
  qs.set("limit", String(paged ? PER_PAGE : MOST_AT_ONCE));
  if (paged) qs.set("offset", String((page - 1) * PER_PAGE));
  // Open ones first, then ones with no listed hours, then closed. The shuffle still decides within each.
  if (!onMap) qs.set("by_hours", "true");
  const [cats, res, town] = await Promise.all([
    serverApi<Category[]>("/categories"),
    serverApi<Found>(`/businesses?${qs}`),
    // Landmarks are extra: the map still works if they can't be loaded.
    onMap ? serverApi<{ places: MapPlace[] }>("/town").catch(() => null) : null,
  ]);
  // The API sends at most 100 at a time, so a bigger directory takes more than one request.
  while (!onMap && !paged && res.items.length < res.total) {
    qs.set("offset", String(res.items.length));
    const more = await serverApi<Found>(`/businesses?${qs}`);
    if (more.items.length === 0) break;
    res.items.push(...more.items);
  }
  const link = (patch: Search) => {
    const p = new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.category ? { category: sp.category } : {}), ...(sp.open ? { open: "1" } : {}),
      ...(chosen.length ? { amenity: chosen.join(",") } : {}), ...(onMap ? { view: "map" } : {}), seed });
    Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    return `/directory?${p}`;
  };
  const toggle = (k: string) => {
    const next = chosen.includes(k) ? chosen.filter((x) => x !== k) : [...chosen, k];
    return link({ amenity: next.join(",") || undefined, page: undefined });
  };
  // Page 1 keeps "page=1" in its address, so going back to it isn't counted as a new search.
  const pageLink = (n: number) => link({ page: String(n) });
  const lastPage = Math.max(1, Math.ceil(res.total / PER_PAGE));
  if (paged && page > lastPage) redirect(pageLink(lastPage));

  // While browsing, one section for each group of hours that has anyone in it.
  const sections = res.groups
    ? GROUPS.map((group) => ({ group, items: res.items.filter((b) => (b.hours_group ?? hoursGroup(b)) === group) })).filter((x) => x.items.length > 0)
    : [];
  const nobodyOpen = sections.length > 0 && sections[0].group !== "open";

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Local businesses" title="Directory"
        action={<AddBusinessButton />} />
      {/* A search is counted when it's made, not again for each page of its results. */}
      {!sp.page && <Track event="search" query={sp.q} results={res.total} />}
      <form className="flex max-w-xl gap-2">
        {/* The key resets the field when the address changes, for example after "browse everything". */}
        <SearchBox key={sp.q ?? ""} defaultValue={sp.q} placeholder="Search businesses" />
        {sp.category && <input type="hidden" name="category" value={sp.category} />}
        {chosen.length > 0 && <input type="hidden" name="amenity" value={chosen.join(",")} />}
        {onMap && <input type="hidden" name="view" value="map" />}
        <input type="hidden" name="seed" value={seed} />
        <button className="btn btn-primary"><Icon name="search" />Search</button>
      </form>
      {/* On a phone the filters are one row that scrolls sideways, so the first businesses show without scrolling down. */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden">
        <Link rel="nofollow" href={link({ open: sp.open ? undefined : "1" })} aria-current={sp.open ? "true" : undefined}
          className={sp.open ? "chip border-green-ink bg-green-wash font-medium text-green-ink hover:bg-green-wash" : "chip"}>
          <span className={`size-1.5 rounded-full ${sp.open ? "bg-green-ink" : "bg-edge"}`} />Open now
        </Link>
        {cats.map((c) => (
          <Link key={c.id} rel="nofollow" href={link({ category: sp.category === c.id ? undefined : c.id })}
            aria-current={sp.category === c.id ? "true" : undefined}
            className={`chip ${sp.category === c.id ? "chip-on" : ""}`}>
            {c.name} <span className="opacity-60">{c.count}</span>
          </Link>
        ))}
      </div>
      {/* Built from the facts each listing already has. Links, not a form, so it works without JavaScript and each choice can be shared. */}
      <details key={`amenities-${chosen.join(",")}`} open={chosen.length > 0} className="group card !p-0">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="text-sm font-medium text-ink">Access and amenities{chosen.length > 0 && <span className="font-normal text-muted"> · {chosen.length} chosen</span>}</span>
          <span className="chip">
            <span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span>
            <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-180">▾</span>
          </span>
        </summary>
        <div className="space-y-3 border-t border-line px-4 py-3">
          {AMENITY_GROUPS.map((group) => {
            const options = Object.entries(AMENITIES).filter(([k, a]) => a.group === group && (chosen.includes(k) || (res.amenity_counts?.[k] ?? 0) > 0));
            if (!options.length) return null;
            return (
              <div key={group} className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">{group}</p>
                <div className="flex flex-wrap gap-2">
                  {options.map(([k, a]) => (
                    <Link key={k} rel="nofollow" href={toggle(k)} aria-current={chosen.includes(k) ? "true" : undefined} className={`chip ${chosen.includes(k) ? "chip-on" : ""}`}>
                      {a.label}{chosen.includes(k) ? <span aria-hidden="true">×</span> : <span className="opacity-60">{res.amenity_counts?.[k] ?? 0}</span>}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
          <p className="meta">Shows places whose listing says they offer it. Many listings don&apos;t say yet, so a place left out may still offer it: call ahead if you need to be sure.
            {chosen.length > 0 && <> <Link rel="nofollow" href={link({ amenity: undefined, page: undefined })} className="link">Clear these</Link></>}</p>
        </div>
      </details>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="eyebrow">{res.total} {res.total === 1 ? "business" : "businesses"}
          {paged && lastPage > 1 && ` · showing ${(page - 1) * PER_PAGE + 1} to ${(page - 1) * PER_PAGE + res.items.length}`}
          {!onMap && res.total > 1 && (searching ? " · best matches first" : !sp.open && " · open ones first")}</p>
        <nav aria-label="Choose how to see the results" className="flex gap-2">
          <Link rel="nofollow" href={link({ view: undefined })} aria-current={!onMap ? "true" : undefined} className={`chip ${!onMap ? "chip-on" : ""}`}>List</Link>
          <Link rel="nofollow" href={link({ view: "map" })} aria-current={onMap ? "true" : undefined} className={`chip ${onMap ? "chip-on" : ""}`}><Icon name="pin" size={14} />Map</Link>
        </nav>
      </div>
      {res.total === 0 && chosen.length > 0 && (
        <p className="empty">
          No listing here says it offers {chosen.length === 1 ? "that" : "all of these"} yet. Many listings don&apos;t say what they offer, so
          try fewer options or <Link rel="nofollow" href={link({ amenity: undefined, page: undefined })} className="link">clear them</Link>.
        </p>
      )}
      {res.total === 0 && !chosen.length && (
        <p className="empty">
          Nothing in Fergie matches yet. We count searches like this to show the town what&apos;s missing.
          Try a broader word, or <Link href="/directory" className="link">browse everything</Link>.
        </p>
      )}
      {onMap && res.total > 0 && <TownMap key={`${filters}-${sp.focus ?? ""}`} businesses={res.items} places={town?.places ?? []} focus={sp.focus} />}
      {!onMap && searching && <Cards items={res.items} title="h2" />}
      {!onMap && nobodyOpen && <p className="empty">Nothing here is listed as open right now. Unfold a group below to see the rest.</p>}
      {!onMap && sections.map(({ group, items }) => {
        const heading = (
          <h2 id={`hours-${group}`} className="flex items-center gap-2 text-lg font-semibold text-[var(--kind-ink)]">
            <HoursIcon group={group} size={20} />{HOURS_LABEL[group]}
            <span className="text-sm font-normal text-muted">{items.length}</span>
          </h2>
        );
        // Open ones are what people came for, so they're always on show.
        return group === "open" ? (
          <section key={group} className="hours-open space-y-3" aria-labelledby={`hours-${group}`}>
            <div className="border-b-2 border-[var(--kind-ink)] pb-2">{heading}</div>
            <Cards items={items} title="h3" />
          </section>
        ) : (
          // The browser's own fold: it works without JavaScript and with a keyboard. The key shuts it
          // again when the filters change.
          <details key={`${group}-${filters}`} className={`group hours-${group} space-y-3`}>
            <summary className="kind-card card card-hover flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 !py-3 [&::-webkit-details-marker]:hidden">
              {heading}
              <span className="chip">
                <span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span>
                <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-180">▾</span>
              </span>
            </summary>
            <div className="pt-3"><Cards items={items} title="h3" /></div>
          </details>
        );
      })}
      {paged && <Pagination label="Pages of businesses" page={page} last={lastPage} href={pageLink} />}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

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

export const metadata: Metadata = pageMeta({ title: "Directory", description: "Every business in Fergie: search, browse, see who's open.", path: "/directory" });

type Search = { q?: string; category?: string; open?: string; view?: string; focus?: string; page?: string; seed?: string };
const PER_PAGE = 12;
const MOST_AT_ONCE = 100;
const GROUPS: HoursGroup[] = ["open", "unlisted", "closed", "gone"];
type Found = { total: number; items: Business[]; groups?: Record<HoursGroup, number> };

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
    const p = new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.category ? { category: sp.category } : {}), ...(sp.open ? { open: "1" } : {}), ...(onMap ? { view: "map" } : {}), seed });
    Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    return `/directory?${p}`;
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
        <SearchBox key={sp.q ?? ""} defaultValue={sp.q} placeholder="What are you looking for?" />
        {sp.category && <input type="hidden" name="category" value={sp.category} />}
        {onMap && <input type="hidden" name="view" value="map" />}
        <input type="hidden" name="seed" value={seed} />
        <button className="btn btn-primary"><Icon name="search" />Search</button>
      </form>
      <div className="flex flex-wrap gap-2">
        <Link href={link({ open: sp.open ? undefined : "1" })} aria-current={sp.open ? "true" : undefined}
          className={sp.open ? "chip border-green-ink bg-green-wash font-medium text-green-ink hover:bg-green-wash" : "chip"}>
          <span className={`size-1.5 rounded-full ${sp.open ? "bg-green-ink" : "bg-edge"}`} />Open now
        </Link>
        {cats.map((c) => (
          <Link key={c.id} href={link({ category: sp.category === c.id ? undefined : c.id })}
            aria-current={sp.category === c.id ? "true" : undefined}
            className={`chip ${sp.category === c.id ? "chip-on" : ""}`}>
            {c.name} <span className="opacity-60">{c.count}</span>
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="eyebrow">{res.total} {res.total === 1 ? "business" : "businesses"}
          {paged && lastPage > 1 && ` · showing ${(page - 1) * PER_PAGE + 1} to ${(page - 1) * PER_PAGE + res.items.length}`}
          {!onMap && res.total > 1 && (searching ? " · best matches first" : !sp.open && " · open ones first")}</p>
        <nav aria-label="Choose how to see the results" className="flex gap-2">
          <Link href={link({ view: undefined })} aria-current={!onMap ? "true" : undefined} className={`chip ${!onMap ? "chip-on" : ""}`}>List</Link>
          <Link href={link({ view: "map" })} aria-current={onMap ? "true" : undefined} className={`chip ${onMap ? "chip-on" : ""}`}><Icon name="pin" size={14} />Map</Link>
        </nav>
      </div>
      {res.total === 0 && (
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

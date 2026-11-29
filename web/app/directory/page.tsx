import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { serverApi } from "@/lib/api";
import type { Business, Category } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { OpenBadge } from "@/components/OpenBadge";
import { Track } from "@/components/Track";
import { SearchBox } from "@/components/SearchBox";
import { TownMap } from "@/components/TownMap";
import type { MapPlace } from "@/lib/geo";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Directory", description: "Every business in Fergie: search, browse, see who's open.", path: "/directory" });

type Search = { q?: string; category?: string; open?: string; view?: string; focus?: string; page?: string; seed?: string };
const PER_PAGE = 12;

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
  // The map draws every result; the list asks the API for one page of them.
  const page = onMap ? 1 : Math.max(1, Math.floor(Number(sp.page)) || 1);
  const filters = qs.toString();
  qs.set("order", "shuffle");
  qs.set("seed", seed);
  qs.set("limit", String(onMap ? 100 : PER_PAGE));
  if (!onMap) qs.set("offset", String((page - 1) * PER_PAGE));
  const [cats, res, town] = await Promise.all([
    serverApi<Category[]>("/categories"),
    serverApi<{ total: number; items: Business[] }>(`/businesses?${qs}`),
    // Landmarks are extra: the map still works if they can't be loaded.
    onMap ? serverApi<{ places: MapPlace[] }>("/town").catch(() => null) : null,
  ]);
  const link = (patch: Search) => {
    const p = new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.category ? { category: sp.category } : {}), ...(sp.open ? { open: "1" } : {}), ...(onMap ? { view: "map" } : {}), seed });
    Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    return `/directory?${p}`;
  };
  // Page 1 keeps "page=1" in its address, so going back to it isn't counted as a new search.
  const pageLink = (n: number) => link({ page: String(n) });
  const lastPage = Math.max(1, Math.ceil(res.total / PER_PAGE));
  if (!onMap && page > lastPage) redirect(pageLink(lastPage));

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Local businesses" title="Directory"
        action={<Link href="/businesses/new" className="btn btn-secondary"><Icon name="plus" />Add your business</Link>} />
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
          {!onMap && lastPage > 1 && ` · showing ${(page - 1) * PER_PAGE + 1} to ${(page - 1) * PER_PAGE + res.items.length}`}</p>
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
      {!onMap && <ul className="grid gap-4 sm:grid-cols-2">
        {res.items.map((b, i) => (
          <li key={b.id} className="card card-hover rise flex flex-col items-start gap-2" style={{ "--index": Math.min(i, 6) } as React.CSSProperties}>
            <h2 className="card-title"><Link href={`/businesses/${b.id}`} className="card-link">{b.name}</Link></h2>
            <p className="meta capitalize">{[b.subcategory, b.address?.neighbourhood?.replace("-", " ")].filter(Boolean).join(" · ")}</p>
            <p className="line-clamp-2 flex-1 text-sm">{b.description}</p>
            <OpenBadge b={b} />
          </li>
        ))}
      </ul>}
      {!onMap && <Pagination label="Pages of businesses" page={page} last={lastPage} href={pageLink} />}
    </div>
  );
}

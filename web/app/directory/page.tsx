import type { Metadata } from "next";
import Link from "next/link";

import { serverApi } from "@/lib/api";
import type { Business, Category } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { OpenBadge } from "@/components/OpenBadge";
import { Track } from "@/components/Track";
import { SearchBox } from "@/components/SearchBox";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Directory", description: "Every business in Fergie: search, browse, see who's open.", path: "/directory" });

type Search = { q?: string; category?: string; open?: string };

export default async function Directory({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  if (sp.q) qs.set("q", sp.q);
  if (sp.category) qs.set("category", sp.category);
  if (sp.open) qs.set("open", "true");
  qs.set("limit", "100");
  const [cats, res] = await Promise.all([
    serverApi<Category[]>("/categories"),
    serverApi<{ total: number; items: Business[] }>(`/businesses?${qs}`),
  ]);
  const link = (patch: Search) => {
    const p = new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.category ? { category: sp.category } : {}), ...(sp.open ? { open: "1" } : {}) });
    Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    return `/directory?${p}`;
  };

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Local businesses" title="Directory" />
      <Track event="search" query={sp.q} results={res.total} />
      <form className="flex max-w-xl gap-2">
        {/* The key resets the field when the address changes, for example after "browse everything". */}
        <SearchBox key={sp.q ?? ""} defaultValue={sp.q} placeholder="What are you looking for?" />
        {sp.category && <input type="hidden" name="category" value={sp.category} />}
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
      <p className="eyebrow">{res.total} {res.total === 1 ? "business" : "businesses"}</p>
      {res.total === 0 && (
        <p className="empty">
          Nothing in Fergie matches yet. We count searches like this to show the town what&apos;s missing.
          Try a broader word, or <Link href="/directory" className="link">browse everything</Link>.
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {res.items.map((b, i) => (
          <li key={b.id} className="card card-hover rise flex flex-col items-start gap-2" style={{ "--index": Math.min(i, 6) } as React.CSSProperties}>
            <h2 className="card-title"><Link href={`/businesses/${b.id}`} className="card-link">{b.name}</Link></h2>
            <p className="meta capitalize">{[b.subcategory, b.address?.neighbourhood?.replace("-", " ")].filter(Boolean).join(" · ")}</p>
            <p className="line-clamp-2 flex-1 text-sm">{b.description}</p>
            <OpenBadge b={b} />
          </li>
        ))}
      </ul>
    </div>
  );
}

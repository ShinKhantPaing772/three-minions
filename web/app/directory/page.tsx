import type { Metadata } from "next";
import Link from "next/link";

import { serverApi } from "@/lib/api";
import type { Business, Category } from "@/lib/types";
import { OpenBadge } from "@/components/OpenBadge";
import { Track } from "@/components/Track";

export const metadata: Metadata = { title: "Directory", description: "Every business in Fergie: search, browse, see who's open." };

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
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Directory</h1>
      <Track event="search" query={sp.q} results={res.total} />
      <form className="flex gap-2 max-w-xl">
        <label htmlFor="q" className="sr-only">Search</label>
        <input id="q" name="q" defaultValue={sp.q} placeholder="What are you looking for?"
          className="flex-1 min-w-0 rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2" />
        {sp.category && <input type="hidden" name="category" value={sp.category} />}
        <button className="rounded-md bg-foreground text-background px-4">Search</button>
      </form>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href={link({ open: sp.open ? undefined : "1" })}
          className={`rounded-full border px-3 py-1 ${sp.open ? "bg-green-100 dark:bg-green-900/40 border-green-600" : "border-black/15 dark:border-white/20"}`}>
          Open now
        </Link>
        {cats.map((c) => (
          <Link key={c.id} href={link({ category: sp.category === c.id ? undefined : c.id })}
            className={`rounded-full border px-3 py-1 ${sp.category === c.id ? "bg-foreground text-background" : "border-black/15 dark:border-white/20"}`}>
            {c.name} <span className="opacity-60">{c.count}</span>
          </Link>
        ))}
      </div>
      <p className="text-sm opacity-70">{res.total} {res.total === 1 ? "business" : "businesses"}</p>
      {res.total === 0 && (
        <p className="rounded-md border border-dashed p-4 text-sm">
          Nothing in Fergie matches yet. We count searches like this to show the town what&apos;s missing.
          Try a broader word, or <Link href="/directory" className="underline">browse everything</Link>.
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {res.items.map((b) => (
          <li key={b.id} className="rounded-lg border border-black/10 dark:border-white/15 p-4">
            <Link href={`/businesses/${b.id}`} className="font-medium hover:underline">{b.name}</Link>
            <p className="text-xs opacity-70">{b.subcategory} · {b.address?.neighbourhood?.replace("-", " ")}</p>
            <p className="text-sm mt-1 line-clamp-2">{b.description}</p>
            <OpenBadge b={b} />
          </li>
        ))}
      </ul>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";

import { DisciplineTag, FamilyIcon, familyClass } from "@/components/CreatorKind";
import { ListSearch } from "@/components/ListSearch";
import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { family, FAMILY_LABEL, works, type Creator, type Family } from "@/lib/creators";
import { readSearch, saysAll } from "@/lib/search";
import { shuffled } from "@/lib/shuffle";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Local artists",
  description: "Fergie's painters, makers, musicians and writers: their work and where to find them.",
  path: "/artists",
});

const FAMILIES = Object.keys(FAMILY_LABEL) as Family[];

/** One filter button, with the number of artists written underneath in words. It keeps your place on the page. */
function Choice({ href, on, count, look, children }: { href: string; on: boolean; count: number; look?: string; children: React.ReactNode }) {
  return (
    <Link href={href} scroll={false} aria-current={on ? "true" : undefined}
      className={`chip flex-col !items-start !gap-0 !py-1.5 ${look ? `kind-filter ${look}` : ""} ${on ? "chip-on" : ""} ${count === 0 && !on ? "opacity-60" : ""}`}>
      <span className="flex items-center gap-1.5 font-medium">{children}</span>
      <span className="text-xs tabular-nums opacity-70">{count} {count === 1 ? "artist" : "artists"}</span>
    </Link>
  );
}

export default async function Artists({ searchParams }: { searchParams: Promise<{ show?: string; seed?: string; q?: string }> }) {
  const sp = await searchParams;
  // As in the directory: a new order on each visit, held still while someone filters.
  const seed = /^\d{1,9}$/.test(sp.seed ?? "") ? sp.seed! : String(Math.floor(Math.random() * 1e9));
  const all = await serverApi<Creator[]>("/creators");
  const q = readSearch(sp.q);
  const found = q ? all.filter((c) => saysAll(q, c.name, c.discipline, FAMILY_LABEL[family(c.discipline)], c.bio, ...c.works.map((w) => w.title))) : all;
  // Each button counts what it would show for the words searched. Every kind stays, so the row doesn't jump.
  const counts = (f: Family) => found.filter((c) => family(c.discipline) === f).length;
  const present = FAMILIES.filter((f) => all.some((c) => family(c.discipline) === f));
  const chosen = present.find((f) => f === sp.show);
  const link = (f?: Family, words = q) => `/artists?${new URLSearchParams({ ...(f ? { show: f } : {}), ...(words ? { q: words } : {}), seed })}`;
  // Shuffled before searching and filtering, so artists keep their places relative to each other.
  const matching = new Set(found.map((c) => c.id));
  const shown = shuffled(all, Number(seed)).filter((c) => matching.has(c.id) && (!chosen || family(c.discipline) === chosen));
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Made in Fergie" title="Local artists">
        <p>Painters, makers, musicians and writers from around town. See what they make, then reach them on their own sites.</p>
      </PageHeader>

      {all.length > 0 && (
        <div className="space-y-3">
          <ListSearch action="/artists" label="Search artists and their work" placeholder="Try quilt, paintings or songs" q={q} keep={{ show: chosen, seed }} clearHref={link(chosen, "")} />
          <nav aria-label="Filter by kind of work" className="flex flex-wrap gap-2">
            <Choice href={link()} on={!chosen} count={found.length}>Everyone</Choice>
            {present.map((f) => (
              <Choice key={f} href={link(f)} on={chosen === f} count={counts(f)} look={familyClass(f)}><FamilyIcon of={f} />{FAMILY_LABEL[f]}</Choice>
            ))}
          </nav>
          <p className="meta" role="status">
            Showing {shown.length} of {all.length} {all.length === 1 ? "artist" : "artists"} · in a new order on each visit
            {chosen && <> · <Link href={link()} scroll={false} className="link">Clear filter</Link></>}
          </p>
        </div>
      )}

      <ul className="grid gap-4 sm:grid-cols-2">
        {shown.map((c, i) => (
          <li key={c.id} className={`${familyClass(family(c.discipline))} card card-hover kind-card rise flex flex-col items-start gap-2`}
            style={{ "--index": Math.min(i, 6) } as React.CSSProperties}>
            <DisciplineTag discipline={c.discipline} />
            <h2 className="card-title"><Link href={`/artists/${c.id}`} className="card-link">{c.name}</Link></h2>
            {c.bio && <p className="line-clamp-3 text-sm">{c.bio}</p>}
            {c.works.length > 0 && (
              <p className="mt-auto pt-1 text-sm text-muted">
                {c.works.slice(0, 2).map((w) => w.title).join(" · ")}{c.works.length > 2 ? ` · and ${c.works.length - 2} more` : ""}
              </p>
            )}
            <p className="meta">{c.works.length ? `${works(c.works.length)} listed` : "No works listed yet"}</p>
          </li>
        ))}
      </ul>
      {all.length === 0 && <p className="empty">No artists listed yet.</p>}
      {all.length > 0 && shown.length === 0 && (
        <p className="empty">
          We couldn&apos;t find anyone for that. <Link href={`/artists?${new URLSearchParams({ seed })}`} scroll={false} className="link">See every artist</Link>
        </p>
      )}
    </div>
  );
}

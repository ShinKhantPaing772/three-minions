import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { worksText, type CreatorSummary } from "@/lib/creators";
import { shuffled } from "@/lib/shuffle";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Local creators",
  description: "Fergie's painters, potters, poets, musicians and makers, and the work they've made here.",
  path: "/creators",
});

export default async function Creators({ searchParams }: { searchParams: Promise<{ seed?: string }> }) {
  const sp = await searchParams;
  // A new order on each visit, so no name always sits at the top. The seed keeps it still on reload.
  const seed = /^\d{1,9}$/.test(sp.seed ?? "") ? sp.seed! : String(Math.floor(Math.random() * 1e9));
  const all = await serverApi<CreatorSummary[]>("/creators").catch(() => null);
  const creators = all ? shuffled(all, Number(seed)) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <PageHeader eyebrow="Around town" title="Local creators">
        <p>Painters, potters, poets, musicians and makers who live and work in Fergie. Each one has a page with their work, and a link to their own site, where you can reach them or buy from them.</p>
      </PageHeader>
      {!creators ? <p className="empty" role="alert">Couldn&apos;t load the creators. <Link href="/creators" className="link">Try again</Link></p>
        : !creators.length ? <p className="empty">No creators listed yet.</p> : (
        <>
          <p className="meta">{creators.length} creators · in a new order on each visit</p>
          <ul className="grid gap-4 sm:grid-cols-2">
            {creators.map((c, i) => (
              <li key={c.id} className="card card-hover rise flex flex-col items-start gap-2" style={{ "--index": Math.min(i, 6) } as React.CSSProperties}>
                {c.discipline && <p className="eyebrow">{c.discipline}</p>}
                <h2 className="card-title"><Link href={`/creators/${c.id}`} className="card-link">{c.name}</Link></h2>
                {c.bio && <p className="line-clamp-3 flex-1 text-sm">{c.bio}</p>}
                <p className="flex flex-wrap gap-1.5">
                  <span className="tag tag-plain">{worksText(c.work_count)}</span>
                  {c.sells_prints && <span className="tag tag-green">Sells prints</span>}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

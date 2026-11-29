import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { DisciplineTag, FamilyIcon, familyClass } from "@/components/CreatorKind";
import { Icon } from "@/components/Icon";
import { ShareButton } from "@/components/ShareButton";
import { serverApiIfFound } from "@/lib/api";
import { host, refHref } from "@/lib/community";
import { family, LICENCE_URL, works, type Creator, type Family, type Work } from "@/lib/creators";
import { clip, pageMeta } from "@/lib/site";

const load = (id: string) => serverApiIfFound<Creator>(`/creators/${encodeURIComponent(id)}`);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const c = await load((await params).id);
  if (!c) return { title: "Artist not found" };
  return pageMeta({ title: c.name, shareTitle: `${c.name} · ${c.discipline ?? "Local artist"} in Fergie`,
    description: clip(c.bio ?? `${c.name}, ${c.discipline ?? "a local artist"} in Fergie.`), path: `/artists/${c.id}`, type: "article" });
}

function WorkCard({ w, of }: { w: Work; of: Family }) {
  const facts = [w.medium, w.year, w.dimensions, w.edition, w.series ? `Series: ${w.series}` : null].filter(Boolean).join(" · ");
  const depicts = w.depicts && refHref(w.depicts);
  return (
    <li className={`${familyClass(of)} card !p-0 overflow-hidden`}>
      {/* A plain panel, not a picture: we have no images of these works, and another work's mustn't stand in. */}
      <div aria-hidden="true" className="flex h-24 items-center justify-center bg-[var(--kind-wash)] text-[var(--kind-ink)]">
        <FamilyIcon of={of} size={34} />
      </div>
      <div className="space-y-2 p-5">
        <h3 className="card-title">{w.title}</h3>
        {facts && <p className="meta">{facts}</p>}
        {w.depicts && (
          <p className="text-sm">Shows: {depicts ? <Link href={depicts} className="link">{w.depicts.name}</Link> : w.depicts.name}</p>
        )}
        {w.open_to_selling_prints && (
          <p className="text-sm font-medium text-ink">
            Open to selling prints{w.price_from ? `, from $${w.price_from.toLocaleString("en-CA")}` : ""}. Ask the artist.
          </p>
        )}
        <div className="space-y-0.5 border-t border-line pt-2 text-sm text-muted">
          {w.licence && (
            <p>
              Licence: {LICENCE_URL[w.licence] ? <a href={LICENCE_URL[w.licence]} rel="license noopener" className="link">{w.licence}</a> : w.licence}
              {w.licence === "All rights reserved" && ". Ask the artist before using it."}
            </p>
          )}
          {w.credit_line && <p>Credit: {w.credit_line}</p>}
        </div>
      </div>
    </li>
  );
}

export default async function Artist({ params }: { params: Promise<{ id: string }> }) {
  const c = await load((await params).id);
  if (!c) notFound();
  const of = family(c.discipline);
  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <BackLink href="/artists">All local artists</BackLink>
      <header className="space-y-3 border-b border-line pb-6">
        <DisciplineTag discipline={c.discipline} />
        <h1 className="page-title break-words">{c.name}</h1>
        {c.bio && <p className="lede">{c.bio}</p>}
        {c.website && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
            <a href={c.website} rel="noopener" className="btn btn-primary"><Icon name="globe" />Visit their website</a>
            <span className="meta break-all">{host(c.website)}</span>
          </p>
        )}
      </header>

      <section className="space-y-4" aria-labelledby="works">
        <h2 id="works" className="section-title">{c.works.length ? works(c.works.length) : "Works"}</h2>
        {c.works.length > 0 ? (
          <>
            <p className="text-sm text-muted">We don&apos;t have pictures of these works yet.</p>
            <ul className="grid gap-4 sm:grid-cols-2">{c.works.map((w) => <WorkCard key={w.id} w={w} of={of} />)}</ul>
          </>
        ) : <p className="empty">No works listed yet.</p>}
      </section>

      <ShareButton title={`${c.name}, ${c.discipline ?? "local artist"} in Fergie`} />
    </article>
  );
}

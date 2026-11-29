import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { Icon } from "@/components/Icon";
import { ShareButton } from "@/components/ShareButton";
import { serverApiIfFound } from "@/lib/api";
import { licenceUrl, worksText, type Creator, type Work } from "@/lib/creators";
import { clip, pageMeta, SITE_URL } from "@/lib/site";

const load = (id: string) => serverApiIfFound<Creator>(`/creators/${encodeURIComponent(id)}`);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const c = await load((await params).id);
  if (!c) return { title: "Creator not found" };
  return pageMeta({ title: c.name, path: `/creators/${c.id}`,
    description: clip(`${c.discipline ? `${c.discipline} in Fergie, ON. ` : ""}${c.bio ?? ""}`) });
}

/** schema.org data, only from what the record says: the person, and each confirmed work. */
function jsonLd(c: Creator) {
  const url = `${SITE_URL}/creators/${c.id}`;
  return [
    { "@context": "https://schema.org", "@type": "Person", "@id": url, url, name: c.name, jobTitle: c.discipline ?? undefined,
      description: c.bio ?? undefined, sameAs: c.website ? [c.website] : undefined,
      homeLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: "Fergie", addressRegion: "ON", addressCountry: "CA" } } },
    ...c.works.map((w) => ({
      "@context": "https://schema.org", "@type": "CreativeWork", name: w.title, creator: { "@id": url },
      dateCreated: w.year ? String(w.year) : undefined, artMedium: w.medium ?? undefined,
      license: licenceUrl(w.licence), creditText: w.credit_line ?? undefined,
      contentLocation: w.depicts ? { "@type": "Place", name: w.depicts.name } : undefined,
    })),
  ];
}

function WorkCard({ w, site }: { w: Work; site?: string | null }) {
  const cc = licenceUrl(w.licence);
  const details = [w.medium, w.dimensions, w.edition].filter(Boolean).join(" · ");
  return (
    <li className="card space-y-2">
      <h3 className="card-title">{w.title}{w.year ? <span className="font-normal text-muted">, {w.year}</span> : null}</h3>
      {details && <p className="text-sm">{details}</p>}
      {w.series && <p className="meta">Part of the series &ldquo;{w.series}&rdquo;</p>}
      {w.depicts && <p className="flex items-center gap-1.5 text-sm"><Icon name="pin" size={14} />Shows {w.depicts.name}</p>}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {w.open_to_selling_prints && (
          <span className="tag tag-green">Prints for sale{w.price_from ? ` from $${w.price_from}` : ""}</span>
        )}
        {w.licence && (cc ? <a href={cc} rel="noopener license" className="link">{w.licence}</a> : <span className="text-muted">{w.licence}</span>)}
      </p>
      {w.open_to_selling_prints && site && <p className="meta">Ask for a print on the creator&apos;s own site. Fergie doesn&apos;t sell or take a cut.</p>}
      {w.credit_line && <p className="meta">Credit: {w.credit_line}</p>}
    </li>
  );
}

export default async function CreatorPage({ params }: { params: Promise<{ id: string }> }) {
  const c = await load((await params).id);
  if (!c) notFound();
  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(c)).replace(/</g, "\\u003c") }} />
      <BackLink href="/creators">All creators</BackLink>
      <header className="space-y-3 border-b border-line pb-6">
        {c.discipline && <p className="eyebrow">{c.discipline}</p>}
        <h1 className="page-title break-words">{c.name}</h1>
        {c.bio && <p className="lede">{c.bio}</p>}
        <p className="flex flex-wrap gap-1.5">
          <span className="tag tag-plain">{worksText(c.work_count)}</span>
          {c.followers && <span className="tag tag-plain">{c.followers} people follow their work</span>}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          {c.website && <a href={c.website} rel="noopener" className="btn btn-primary"><Icon name="globe" />Visit their website</a>}
          <ShareButton title={`${c.name}${c.discipline ? `, ${c.discipline.toLowerCase()}` : ""} in Fergie`} />
        </div>
        {!c.website && <p className="meta">No website is listed. Look for them at the town&apos;s markets and events.</p>}
      </header>

      <section className="space-y-4" aria-labelledby="works-heading">
        <h2 id="works-heading" className="section-title">Work</h2>
        {c.works.length ? <ul className="grid gap-4 sm:grid-cols-2">{c.works.map((w) => <WorkCard key={w.id} w={w} site={c.website} />)}</ul>
          : <p className="empty">No work is listed yet.</p>}
        {c.works_being_checked > 0 && (
          <p className="meta">{c.works_being_checked === 1 ? "One more work isn't shown" : `${c.works_being_checked} more works aren't shown`} while we confirm who made {c.works_being_checked === 1 ? "it" : "them"}.</p>
        )}
        <p className="meta">No pictures yet: works are described in words, so nothing here can be mistaken for someone else&apos;s art.</p>
      </section>
    </article>
  );
}

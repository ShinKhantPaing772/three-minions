import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { host, refHref, type Group } from "@/lib/community";
import { STATUS, when, type Ev } from "@/lib/events";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Community groups",
  description: "Fergie's clubs, teams, churches and neighbours' groups: where they meet, who can join, and how to reach them.",
  path: "/groups",
});

const VERIFICATION: Record<Group["verification"], { tag: string; label: string; note: string }> = {
  verified: { tag: "tag-green", label: "Verified", note: "Who runs it has been confirmed." },
  pending: { tag: "tag-yellow", label: "Verification pending", note: "It has asked to be verified, and nobody has checked yet." },
  unverified: { tag: "tag-plain", label: "Not verified", note: "Nobody has confirmed who runs it, so take care before sharing personal details." },
};
const JOINING: Record<string, string> = { open: "Open to anyone", request: "Ask the group to join" };

/** An event's day and time in Fergie, with the year when it's not this year. */
function nextWhen(iso: string): string {
  const year = (d: Date) => d.toLocaleDateString("en-CA", { year: "numeric", timeZone: "America/Toronto" });
  const d = new Date(iso);
  return year(d) === year(new Date()) ? when(iso) : d.toLocaleString("en-CA", {
    weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Toronto",
  });
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 sm:grid-cols-[7rem_minmax(0,1fr)]">
      <dt className="text-muted">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Card({ g, events }: { g: Group; events: Ev[] }) {
  const v = VERIFICATION[g.verification] ?? VERIFICATION.unverified;
  const venue = g.meets?.venue;
  const venueHref = venue && refHref(venue);
  const site = g.website || g.external_url;
  const [next, ...later] = events;
  return (
    <li id={g.id} data-reveal className="card scroll-mt-36 space-y-3">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {g.kind && <span className="eyebrow">{g.kind}</span>}
        <span className={`tag ${v.tag}`}>{v.label}</span>
      </p>
      <h3 className="card-title">{g.name}</h3>
      {g.description && <p className="text-sm">{g.description}</p>}
      <dl className="space-y-1 text-sm">
        {g.meets?.schedule && <Fact term="When">{g.meets.schedule}</Fact>}
        {venue && (
          <Fact term="Where">
            {venueHref ? <Link href={venueHref} className="link">{venue.name}</Link> : venue.name}
            {venue.street && venue.street !== venue.name && <span className="text-muted"> · {venue.street}</span>}
          </Fact>
        )}
        {g.membership_policy && <Fact term="Joining">{JOINING[g.membership_policy] ?? g.membership_policy}</Fact>}
        {next && (
          <Fact term="Next event">
            <Link href={`/events/${next.id}`} className="link">{next.title}</Link>
            <span className="text-muted">, {nextWhen(next.starts)}</span>
            {STATUS[next.event_status] && <> <span className="tag tag-yellow">{STATUS[next.event_status]}</span></>}
            {later.length > 0 && <span className="text-muted"> · {later.length} more coming up</span>}
          </Fact>
        )}
      </dl>
      {site && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
          <a href={site} rel="noopener" className="btn btn-secondary">
            <Icon name="globe" />{g.website ? "Visit their website" : "Go to the group"}<span className="sr-only">: {g.name}</span>
          </a>
          <span className="meta break-all">{host(site)}</span>
        </p>
      )}
    </li>
  );
}

export default async function Groups() {
  const [groups, events] = await Promise.all([
    serverApi<Group[]>("/groups"),
    // Only the "Next event" lines use this; the page still shows if it can't be loaded.
    serverApi<Ev[]>("/events").catch(() => [] as Ev[]),
  ]);
  const upcoming = new Map<string, Ev[]>();
  for (const e of events) {
    if (e.organizer?.kind !== "group" || e.event_status === "cancelled") continue;
    upcoming.set(e.organizer.id, [...(upcoming.get(e.organizer.id) ?? []), e]);
  }
  const online = groups.filter((g) => !g.meets);
  const inPerson = groups.filter((g) => g.meets);
  const list = (gs: Group[]) => <ul className="space-y-3">{gs.map((g) => <Card key={g.id} g={g} events={upcoming.get(g.id) ?? []} />)}</ul>;
  return (
    <div className="mx-auto max-w-3xl space-y-12">
      <PageHeader eyebrow="Around town" title="Community groups">
        <p>
          Clubs, teams, churches and neighbours&apos; groups. Each one runs on its own site or page, and that&apos;s where
          you join. This list helps you find them.
        </p>
      </PageHeader>

      <section aria-label="What the labels mean" className="empty space-y-3 text-sm">
        <p>The labels come with the town&apos;s list of groups. This site can&apos;t verify a group yet.</p>
        <ul className="space-y-2">
          {Object.values(VERIFICATION).map((v) => (
            <li key={v.label}><span className={`tag ${v.tag}`}>{v.label}</span> {v.note}</li>
          ))}
        </ul>
      </section>

      {online.length > 0 && (
        <section className="space-y-4">
          <h2 className="section-title">Online</h2>
          <p className="text-sm">Where neighbours already talk. These groups live on other sites, so we link to them rather than copy them.</p>
          {list(online)}
        </section>
      )}

      <section className="space-y-4">
        <h2 className="section-title">Meeting in person</h2>
        {inPerson.length ? list(inPerson) : <p className="empty">No groups listed yet.</p>}
      </section>
    </div>
  );
}

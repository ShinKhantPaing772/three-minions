import type { Metadata } from "next";
import Link from "next/link";

import { TypeIcon, typeClass, typeLabel } from "@/components/GroupType";
import { Icon } from "@/components/Icon";
import { ListSearch } from "@/components/ListSearch";
import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { host, refHref, type Group } from "@/lib/community";
import { STATUS, when, type Ev } from "@/lib/events";
import { readSearch, saysAll } from "@/lib/search";
import { shuffled } from "@/lib/shuffle";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Community groups",
  description: "Fergie's clubs, teams, churches and neighbours' groups: where they meet, who can join, and how to reach them.",
  path: "/groups",
});

// Verification is a small written label in the same plain style for all three, so no group looks promoted.
const VERIFICATION: Record<Group["verification"], { label: string; note: string }> = {
  verified: { label: "Verified", note: "Who runs it has been confirmed." },
  pending: { label: "Verification pending", note: "It has asked to be verified, and nobody has checked yet." },
  unverified: { label: "Not verified", note: "Nobody has confirmed who runs it." },
};
const CAUTION = "Nobody has confirmed who runs it, so take care before sharing personal details.";
const VERIFY_TAG = "tag border border-edge !bg-surface text-muted";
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

function Card({ g, events, index }: { g: Group; events: Ev[]; index: number }) {
  const v = VERIFICATION[g.verification] ?? VERIFICATION.unverified;
  const venue = g.meets?.venue;
  const venueHref = venue && refHref(venue);
  const site = g.website || g.external_url;
  const [next, ...later] = events;
  return (
    // Not the scroll fade: it only restarts on a new page, so after filtering it could leave a card hidden.
    <li id={g.id} className={`${typeClass(g.kind)} card kind-card rise scroll-mt-36 space-y-3`} style={{ "--index": Math.min(index, 6) } as React.CSSProperties}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {g.kind && <span className="kind-tag"><TypeIcon kind={g.kind} />{typeLabel(g.kind)}</span>}
        <span className={VERIFY_TAG}>{v.label}</span>
      </p>
      <h3 className="card-title">{g.name}</h3>
      {/* When and where come first: they decide whether someone can go. */}
      {(g.meets?.schedule || venue) && (
        <div className="space-y-1.5 rounded-lg bg-bone px-3 py-2.5">
          {g.meets?.schedule && (
            <p className="flex items-start gap-2 text-base font-semibold text-ink">
              <span className="mt-1 flex"><Icon name="clock" /></span><span><span className="sr-only">When: </span>{g.meets.schedule}</span>
            </p>
          )}
          {venue && (
            <p className="flex items-start gap-2 text-sm">
              <span className="mt-0.5 flex"><Icon name="pin" /></span>
              <span>
                <span className="sr-only">Where: </span>
                {venueHref ? <Link href={venueHref} className="link">{venue.name}</Link> : venue.name}
                {venue.street && venue.street !== venue.name && <span className="text-muted"> · {venue.street}</span>}
              </span>
            </p>
          )}
        </div>
      )}
      {g.description && <p className="text-sm">{g.description}</p>}
      {(g.membership_policy || next) && (
        <dl className="space-y-1 text-sm">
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
      )}
      {/* The advice stays on the card itself, where it's needed, not only in the folded guide. */}
      {v === VERIFICATION.unverified && <p className="text-sm text-muted">{CAUTION}</p>}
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

/** One filter button, with the number of groups written underneath in words. It keeps your place on the page. */
function Choice({ href, on, count, look, children }: { href: string; on: boolean; count: number; look?: string; children: React.ReactNode }) {
  return (
    <Link href={href} scroll={false} aria-current={on ? "true" : undefined}
      className={`chip flex-col !items-start !gap-0 !py-1.5 ${look ? `kind-filter ${look}` : ""} ${on ? "chip-on" : ""} ${count === 0 && !on ? "opacity-60" : ""}`}>
      <span className="flex items-center gap-1.5 font-medium">{children}</span>
      <span className="text-xs tabular-nums opacity-70">{count} {count === 1 ? "group" : "groups"}</span>
    </Link>
  );
}

export default async function Groups({ searchParams }: { searchParams: Promise<{ type?: string; seed?: string; q?: string }> }) {
  const sp = await searchParams;
  // A fresh visit gets a new order, so no name always sits at the top. The order's seed travels in the
  // filter links, so the list holds still while someone filters.
  const seed = /^\d{1,9}$/.test(sp.seed ?? "") ? sp.seed! : String(Math.floor(Math.random() * 1e9));
  const [all, events] = await Promise.all([
    serverApi<Group[]>("/groups"),
    // Only the "Next event" lines use this; the page still shows if it can't be loaded.
    serverApi<Ev[]>("/events").catch(() => [] as Ev[]),
  ]);
  const upcoming = new Map<string, Ev[]>();
  for (const e of events) {
    if (e.organizer?.kind !== "group" || e.event_status === "cancelled") continue;
    upcoming.set(e.organizer.id, [...(upcoming.get(e.organizer.id) ?? []), e]);
  }
  const q = readSearch(sp.q);
  const found = q ? all.filter((g) => saysAll(q, g.name, g.description, g.kind && typeLabel(g.kind), g.meets?.schedule, g.meets?.venue?.name, g.meets?.venue?.street)) : all;
  // The types in A to Z order. Each counts the groups it would show for the words searched, and every type
  // stays, so the row doesn't jump. A type we don't have counts as no choice.
  const types = [...new Set(all.flatMap((g) => (g.kind ? [g.kind] : [])))].sort((a, b) => typeLabel(a).localeCompare(typeLabel(b)));
  const counts = new Map(types.map((t) => [t, found.filter((g) => g.kind === t).length]));
  const type = types.find((t) => t === sp.type);
  const link = (t?: string, words = q) => `/groups?${new URLSearchParams({ ...(t ? { type: t } : {}), ...(words ? { q: words } : {}), seed })}`;
  // Shuffled before filtering, so groups keep their places relative to each other.
  const matching = new Set(found.map((g) => g.id));
  const groups = shuffled(all, Number(seed)).filter((g) => matching.has(g.id) && (!type || g.kind === type));
  const online = groups.filter((g) => !g.meets);
  const inPerson = groups.filter((g) => g.meets);
  const list = (gs: Group[]) => <ul className="space-y-3">{gs.map((g, i) => <Card key={g.id} g={g} events={upcoming.get(g.id) ?? []} index={i} />)}</ul>;
  return (
    <div className="space-y-12">
      <PageHeader eyebrow="Around town" title="Community groups">
        <p>
          Clubs, teams, churches and neighbours&apos; groups. Each one runs on its own site or page, and that&apos;s where
          you join. This list helps you find them.
        </p>
      </PageHeader>

      <div className="space-y-4">
        {all.length > 0 && <ListSearch action="/groups" label="Search groups" placeholder="Try choir, hockey or Tuesday" q={q} keep={{ type, seed }} clearHref={link(type, "")} />}
        {all.length > 0 && (
          <nav aria-label="Filter by type of group" className="flex flex-wrap gap-2">
            <Choice href={link()} on={!type} count={found.length}>All types</Choice>
            {types.map((t) => (
              <Choice key={t} href={link(t)} on={type === t} count={counts.get(t)!} look={typeClass(t)}>
                <TypeIcon kind={t} />{typeLabel(t)}
              </Choice>
            ))}
          </nav>
        )}
        <p className="meta" role="status">
          Showing {groups.length} of {all.length} {all.length === 1 ? "group" : "groups"} · in a new order on each visit
          {type && <> · <Link href={link()} scroll={false} className="link">Clear filter</Link></>}
        </p>
        {/* The browser's own fold: it works with a keyboard and without JavaScript. */}
        <details className="rounded-xl border border-line bg-bone px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium text-ink">What do these labels mean?</summary>
          <div className="space-y-3 pt-3">
            <ul className="space-y-2">
              {Object.values(VERIFICATION).map((v) => (
                <li key={v.label}><span className={VERIFY_TAG}>{v.label}</span> {v.note}</li>
              ))}
            </ul>
            <p>Not verified doesn&apos;t mean anything is wrong. The labels come with the town&apos;s list of groups, and this site can&apos;t verify a group yet.</p>
          </div>
        </details>
      </div>

      {online.length > 0 && (
        <section className="space-y-4">
          <h2 className="section-title">Online</h2>
          <p className="text-sm">Where neighbours already talk. These groups live on other sites, so we link to them rather than copy them.</p>
          {list(online)}
        </section>
      )}

      {inPerson.length > 0 && (
        <section className="space-y-4">
          <h2 className="section-title">Meeting in person</h2>
          {list(inPerson)}
        </section>
      )}
      {all.length === 0 && <p className="empty">No groups listed yet.</p>}
      {all.length > 0 && groups.length === 0 && (
        <p className="empty">
          We couldn&apos;t find a group for that. <Link href={`/groups?${new URLSearchParams({ seed })}`} scroll={false} className="link">See every group</Link>
        </p>
      )}
    </div>
  );
}

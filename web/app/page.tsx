import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/Icon";
import { KindTag } from "@/components/KindTag";
import { NotTownAlert } from "@/components/NotTownAlert";
import { SearchBox } from "@/components/SearchBox";
import { serverApi } from "@/lib/api";
import { listings, printDay, townToday, type Listing } from "@/lib/eventRange";
import { placeName, STATUS, timeOnly, type Ev } from "@/lib/events";
import { pageMeta } from "@/lib/site";
import type { Category } from "@/lib/types";

type Town = { name: string; nickname?: string; summary?: string; population?: number; nearby_places?: { name: string; kind?: string; drive_minutes?: number }[] };
type Post = { id: string; kind: string; title: string; author: string; reply_count: number };
/** How many places are open, closed or list no hours, all counted at one moment. */
type Hours = { groups?: { open: number; unlisted: number } };

const TODAY_SHOWN = 3, SOON_SHOWN = 3;

/** Each box on the home page loads on its own, so one failed request doesn't blank the page. */
async function load<T>(path: string): Promise<T | null> {
  try { return await serverApi<T>(path); } catch { return null; }
}


/** A single continuous-line drawing of a main street, with one washed-colour shape behind it. */
function MainStreet() {
  return (
    <svg viewBox="0 0 320 180" className="w-full max-w-xs" aria-hidden="true">
      <circle cx="232" cy="62" r="46" fill="var(--color-yellow-wash)" className="sunrise" />
      <path d="M6 158 H34 V92 L66 66 L98 92 V158 V108 H112 V158 H124 V74 H186 V158 H176 V128 H158 V158 H136 V96 H150 V112 H136 H124 H198 V100 H206 V88 H252 V100 H260 V158 H246 V122 H212 V158 H274 C270 140 262 128 276 116 C290 104 306 120 298 134 C294 142 286 144 284 140 V158 H314"
        pathLength={1} className="draw draw-slow" fill="none" stroke="var(--color-ink)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function More({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="more inline-flex items-center gap-1.5 text-sm font-medium text-ink hover:underline">{children}<span className="nudge"><Icon name="arrow" size={14} /></span></Link>;
}

/** A section's heading with its own coloured drawing, so the boxes are easy to tell apart. */
function Title({ icon, tone, children }: { icon: React.ComponentProps<typeof Icon>["name"]; tone: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className={`section-icon ${tone}`}><Icon name={icon} size={20} /></span>
      <h2 className="section-title">{children}</h2>
    </div>
  );
}

const SHORTCUTS = [
  { href: "/directory?open=1", icon: "clock", tone: "tone-green", name: "Open now", about: "See where you can go right now." },
  { href: "/day", icon: "pin", tone: "tone-purple", name: "Plan a day", about: "Coming to visit? We'll help you fill the day." },
  { href: "/events", icon: "calendar", tone: "tone-blue", name: "What's on", about: "Find something to do, and meet who's behind it." },
] as const;

/** When and where, for one line of a short event list. */
function EventLine({ l, today, dated }: { l: Listing; today: string; dated?: boolean }) {
  const e = l.event;
  const time = l.starts.slice(0, 10) < today ? "Continues" : timeOnly(l.starts);
  const place = placeName(e) ?? (e.attendance_mode === "online" ? "Online" : null);
  return (
    <li className="space-y-0.5 py-2.5 first:pt-0 last:pb-0">
      {dated && <p className="eyebrow">{printDay(l.day, { weekday: "short", month: "short", day: "numeric" })}</p>}
      <p>
        {STATUS[e.event_status] && <span className={`tag mr-2 ${e.event_status === "cancelled" ? "tag-red" : "tag-yellow"}`}>{STATUS[e.event_status]}</span>}
        <Link href={`/events/${e.id}`} className="text-sm font-medium text-ink hover:underline">{e.title}</Link>
      </p>
      <p className="text-sm text-muted">{time}{place ? ` · ${place}` : ""}</p>
    </li>
  );
}

/** What's happening right now: how many places are open, and today's events. */
function TodayPanel({ today, hours, now }: { today: string; hours: Hours | null; now: Listing[] | null }) {
  const open = hours?.groups?.open, unlisted = hours?.groups?.unlisted ?? 0;
  if (open === undefined && now === null) return null;
  return (
    <section aria-labelledby="today" className="rise card !p-0" style={{ "--index": 3 } as React.CSSProperties}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-3">
        <h2 id="today" className="section-title">Today in Fergie</h2>
        <p className="eyebrow">{printDay(today, { weekday: "long", month: "long", day: "numeric" })}</p>
      </div>
      <div className="grid md:grid-cols-[1fr_1.6fr]">
        {open !== undefined && (
          <div className="space-y-2 border-b border-line p-5 md:border-b-0 md:border-r">
            {open > 0 ? (
              <p className="flex items-center gap-3">
                <span className="font-serif text-5xl leading-none text-green-ink">{open}</span>
                <span className="font-medium leading-snug text-ink">{open === 1 ? "place is" : "places are"} open right now, going by their hours</span>
              </p>
            ) : <p className="font-medium text-ink">Nowhere has hours showing it&apos;s open right now.</p>}
            {unlisted > 0 && <p className="text-sm text-muted">{unlisted} more {unlisted === 1 ? "hasn't" : "haven't"} shared hours, so {unlisted === 1 ? "it" : "they"} could be open too.</p>}
            <More href={open > 0 ? "/directory?open=1" : "/directory"}>{open > 0 ? "See where" : "Look through the directory"}</More>
          </div>
        )}
        {now !== null && (
          <div className="space-y-2 p-5">
            <h3 className="eyebrow">Events today</h3>
            {now.length ? (
              <>
                <ul className="divide-y divide-line">{now.slice(0, TODAY_SHOWN).map((l) => <EventLine key={l.event.id} l={l} today={today} />)}</ul>
                {now.length > TODAY_SHOWN && <More href="/events">{now.length - TODAY_SHOWN} more today</More>}
              </>
            ) : <p className="text-sm">Nothing else on the calendar today. Have a look at what&apos;s coming up.</p>}
          </div>
        )}
      </div>
    </section>
  );
}

export const metadata: Metadata = {
  ...pageMeta({ title: "Fergie", description: "Fergie's own front door: local businesses, events and the community board.", path: "/" }),
  title: { absolute: "Fergie" },
};

export default async function Home() {
  const [town, cats, events, board, hours] = await Promise.all([
    load<Town>("/town"), load<Category[]>("/categories"), load<Ev[]>("/events"), load<{ items: Post[] }>("/board?limit=3"),
    load<Hours>("/businesses?by_hours=true&limit=1"),
  ]);
  const today = townToday();
  const dated = events && listings(events, { from: today, to: null });
  const onToday = dated && dated.filter((l) => l.day === today);
  // Today's events are in the panel above, so "Coming up" starts after today.
  const soon = dated?.filter((l) => l.day > today).slice(0, SOON_SHOWN) ?? [];

  return (
    // The space every page leaves under the menu is trimmed here, so today's news starts higher.
    <div className="-mt-4 space-y-10 sm:-mt-9 sm:space-y-12">
      <div className="space-y-6">
        {/* Above its neighbours, so the search suggestions aren't covered by the panel below. */}
        <section className="relative z-20 grid items-center gap-8 md:grid-cols-[1.6fr_1fr]">
          <div className="ruled absolute inset-0 -z-10" />
          <div className="space-y-4">
            {town?.nickname && <p className="eyebrow rise">{town.nickname}</p>}
            <h1 className="page-title rise" style={{ "--index": 1 } as React.CSSProperties}>{town?.name ?? "Fergie"}</h1>
            <p className="lede rise" style={{ "--index": 1 } as React.CSSProperties}>Our made-up little town on the Bannock River. Look up a local shop, see what&apos;s on, or catch up with the neighbours.</p>
            <form action="/directory" className="rise relative z-20 flex max-w-lg gap-2" style={{ "--index": 2 } as React.CSSProperties}>
              <SearchBox placeholder="Plumber, bakery, haircut…" />
              <button className="btn btn-primary"><Icon name="search" />Search</button>
            </form>
          </div>
          <div className="rise hidden justify-self-end md:block" style={{ "--index": 2 } as React.CSSProperties}><MainStreet /></div>
        </section>

        <TodayPanel today={today} hours={hours} now={onToday} />

        <nav aria-label="Shortcuts">
          <ul className="grid gap-3 sm:grid-cols-3">
            {SHORTCUTS.map((c) => (
              <li key={c.href} className={`card card-hover kind-card flex items-start gap-3 !p-4 ${c.tone}`}>
                <span aria-hidden="true" className="section-icon"><Icon name={c.icon} size={20} /></span>
                <span className="min-w-0">
                  <Link href={c.href} className="card-link card-title">{c.name}</Link>
                  <span className="block text-sm text-muted">{c.about}</span>
                </span>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <section className="grid gap-4 md:grid-cols-6" aria-label="Around town">
        <div data-reveal className="card space-y-5 md:col-span-4">
          <Title icon="bag" tone="tone-green">Find a local business</Title>
          {cats && (
            <ul className="flex flex-wrap gap-2">
              {cats.map((c) => (
                <li key={c.id}><Link href={`/directory?category=${c.id}`} className="chip">{c.name}<span className="text-muted">{c.count}</span></Link></li>
              ))}
            </ul>
          )}
          <More href="/directory">Browse the whole directory</More>
        </div>

        <div data-reveal className="card flex flex-col gap-5 md:col-span-2">
          <Title icon="calendar" tone="tone-blue">Coming up</Title>
          {soon.length ? (
            <ul className="flex-1 divide-y divide-line">{soon.map((l) => <EventLine key={l.event.id} l={l} today={today} dated />)}</ul>
          ) : <p className="flex-1 text-sm">{events ? "Nothing more is listed yet." : "Events couldn't be loaded just now."}</p>}
          <More href="/events">All events</More>
        </div>

        <div data-reveal className="card flex flex-col gap-5 md:col-span-3">
          <Title icon="people" tone="tone-teal">On the community board</Title>
          <ul className="flex-1 divide-y divide-line">
            {board?.items.map((p) => (
              <li key={p.id} className="space-y-1 py-3 first:pt-0">
                <p><KindTag kind={p.kind} /></p>
                <Link href={`/board/${p.id}`} className="text-sm font-medium text-ink hover:underline">{p.title}</Link>
                <p className="meta">{p.author} · {p.reply_count} {p.reply_count === 1 ? "reply" : "replies"}</p>
                {p.kind === "road_closure" && <NotTownAlert />}
              </li>
            ))}
          </ul>
          <More href="/board">Read the board</More>
        </div>

        <div data-reveal className="grid gap-4 md:col-span-3">
          <div className="card space-y-3">
            <span className="tag tag-blue">For new businesses</span>
            <Title icon="search" tone="tone-brown">What Fergie is looking for</Title>
            <p className="text-sm">What people have looked for here and couldn&apos;t find in town.</p>
            <More href="/insights">See the gaps</More>
          </div>
          <div className="card space-y-3">
            <span className="tag tag-red">From the town</span>
            <Title icon="megaphone" tone="tone-red">Notices</Title>
            <p className="text-sm">Closures, outages, water and parking.</p>
            <More href="/notices">Read notices</More>
          </div>
        </div>
      </section>

      <section aria-labelledby="about" className="space-y-3 border-t border-line pt-8">
        <h2 id="about" className="section-title">About {town?.name ?? "Fergie"}</h2>
        {town?.summary && <p className="lede">{town.summary}</p>}
        {!!town?.nearby_places?.length && (
          <p className="text-sm text-muted">
            <span className="font-medium text-ink">Nearby by car:</span>{" "}
            {town.nearby_places.map((n, i) => (
              <span key={n.name}>{i > 0 && " · "}<span className="whitespace-nowrap">{n.name}{n.drive_minutes ? `, ${n.drive_minutes} min` : ""}</span></span>
            ))}
          </p>
        )}
        <p><Link href="/demo" className="link text-sm">Try the demo</Link></p>
      </section>
    </div>
  );
}

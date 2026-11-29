import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/Icon";
import { SearchBox } from "@/components/SearchBox";
import { serverApi } from "@/lib/api";
import { pageMeta } from "@/lib/site";
import type { Category } from "@/lib/types";

type Town = { name: string; nickname?: string; summary?: string; population?: number; nearby_places?: { name: string; kind?: string; drive_minutes?: number }[] };
type Ev = { id: string; title: string; starts: string };
type Post = { id: string; title: string; author: string; reply_count: number };

/** Each box on the home page loads on its own, so one failed request doesn't blank the page. */
async function load<T>(path: string): Promise<T | null> {
  try { return await serverApi<T>(path); } catch { return null; }
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });

/** A single continuous-line drawing of a main street, with one washed-colour shape behind it. */
function MainStreet() {
  return (
    <svg viewBox="0 0 320 180" className="w-full max-w-sm" aria-hidden="true">
      <circle cx="232" cy="62" r="46" fill="var(--color-yellow-wash)" className="sunrise" />
      <path d="M6 158 H34 V92 L66 66 L98 92 V158 V108 H112 V158 H124 V74 H186 V158 H176 V128 H158 V158 H136 V96 H150 V112 H136 H124 H198 V100 H206 V88 H252 V100 H260 V158 H246 V122 H212 V158 H274 C270 140 262 128 276 116 C290 104 306 120 298 134 C294 142 286 144 284 140 V158 H314"
        pathLength={1} className="draw draw-slow" fill="none" stroke="var(--color-ink)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function More({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="more inline-flex items-center gap-1.5 text-sm font-medium text-ink hover:underline">{children}<span className="nudge"><Icon name="arrow" size={14} /></span></Link>;
}

export const metadata: Metadata = {
  ...pageMeta({ title: "Fergie", description: "Fergie's own front door: local businesses, events and the community board.", path: "/" }),
  title: { absolute: "Fergie" },
};

export default async function Home() {
  const [town, cats, events, board] = await Promise.all([
    load<Town>("/town"), load<Category[]>("/categories"), load<Ev[]>("/events"), load<{ items: Post[] }>("/board?limit=3"),
  ]);

  return (
    <div className="space-y-16 sm:space-y-24">
      <section className="relative grid items-center gap-10 py-4 sm:py-10 md:grid-cols-[1.4fr_1fr]">
        <div className="ruled absolute inset-0 -z-10" />
        <div className="space-y-6">
          {town?.nickname && <p className="eyebrow rise">{town.nickname}</p>}
          <h1 className="display rise" style={{ "--index": 1 } as React.CSSProperties}>{town?.name ?? "Fergie"}</h1>
          {town?.summary && <p className="lede rise" style={{ "--index": 2 } as React.CSSProperties}>{town.summary}</p>}
          <form action="/directory" className="rise relative z-20 flex max-w-lg gap-2" style={{ "--index": 3 } as React.CSSProperties}>
            <SearchBox placeholder="Plumber, bakery, haircut…" />
            <button className="btn btn-primary"><Icon name="search" />Search</button>
          </form>
          <p className="rise flex flex-wrap gap-x-5 gap-y-2 text-sm" style={{ "--index": 4 } as React.CSSProperties}>
            <Link href="/directory?open=1" className="link">See what&apos;s open now</Link>
            <Link href="/demo" className="link">Try the demo</Link>
          </p>
          {!!town?.nearby_places?.length && (
            <p className="rise text-sm text-muted" style={{ "--index": 5 } as React.CSSProperties}>
              <span className="font-medium text-ink">Nearby by car:</span>{" "}
              {town.nearby_places.map((n, i) => (
                <span key={n.name}>{i > 0 && " · "}<span className="whitespace-nowrap">{n.name}{n.drive_minutes ? `, ${n.drive_minutes} min` : ""}</span></span>
              ))}
            </p>
          )}
        </div>
        <div className="rise hidden justify-self-end md:block" style={{ "--index": 2 } as React.CSSProperties}><MainStreet /></div>
      </section>

      <section className="grid gap-4 md:grid-cols-6" aria-label="Around town">
        <div data-reveal className="card space-y-5 md:col-span-4">
          <h2 className="section-title">Find a local business</h2>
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
          <h2 className="section-title">Coming up</h2>
          <ul className="flex-1 divide-y divide-line">
            {events?.slice(0, 3).map((e) => (
              <li key={e.id} className="py-3 first:pt-0">
                <p className="eyebrow">{day(e.starts)}</p>
                <Link href={`/events/${e.id}`} className="text-sm font-medium text-ink hover:underline">{e.title}</Link>
              </li>
            ))}
          </ul>
          <More href="/events">All events</More>
        </div>

        <div data-reveal className="card flex flex-col gap-5 md:col-span-3">
          <h2 className="section-title">On the community board</h2>
          <ul className="flex-1 divide-y divide-line">
            {board?.items.map((p) => (
              <li key={p.id} className="py-3 first:pt-0">
                <Link href={`/board/${p.id}`} className="text-sm font-medium text-ink hover:underline">{p.title}</Link>
                <p className="meta">{p.author} · {p.reply_count} {p.reply_count === 1 ? "reply" : "replies"}</p>
              </li>
            ))}
          </ul>
          <More href="/board">Read the board</More>
        </div>

        <div data-reveal className="grid gap-4 md:col-span-3">
          <div className="card space-y-3">
            <span className="tag tag-blue">For new businesses</span>
            <h2 className="section-title">What Fergie is looking for</h2>
            <p className="text-sm">Things people search for here and can&apos;t find in town.</p>
            <More href="/insights">See the gaps</More>
          </div>
          <div className="card space-y-3">
            <span className="tag tag-red">From the town</span>
            <h2 className="section-title">Notices</h2>
            <p className="text-sm">Closures, outages, water and parking.</p>
            <More href="/notices">Read notices</More>
          </div>
        </div>
      </section>
    </div>
  );
}

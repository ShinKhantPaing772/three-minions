import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { PlanMap } from "@/components/PlanMap";
import { ShareButton } from "@/components/ShareButton";
import { serverApi } from "@/lib/api";
import { clock, clockRanges } from "@/lib/clock";
import { ACCESS, dayQuery, INTERESTS, LENGTHS, newSeed, readChoices, span, STARTS, TONE, travelWords, whyPicked,
  type Choices, type DayEvent, type DayPlan, type DaySearch, type DayStop } from "@/lib/day";
import { addDays, printDay, townToday } from "@/lib/eventRange";
import { STATUS, timeOnly } from "@/lib/events";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "A day in Fergie", description: "Coming to Fergie? Get ideas for where to go, with a map and what's on that day.", path: "/day" });

/** After early afternoon, someone planning a visit is more likely thinking of tomorrow. */
function usualDate(): string {
  const hour = Number(new Date().toLocaleString("en-CA", { hour: "2-digit", hourCycle: "h23", timeZone: "America/Toronto" }));
  return hour >= 14 ? addDays(townToday(), 1) : townToday();
}

function Form({ c }: { c: Choices }) {
  const today = townToday();
  const starts = STARTS.includes(c.start) ? STARTS : [...STARTS, c.start].sort();
  const lengths = LENGTHS.some(([h]) => h === c.hours) ? LENGTHS : [...LENGTHS, [c.hours, `${c.hours} hours`] as [number, string]];
  return (
    <form action="/day" className="card space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
        <label className="block"><span className="label">Day</span>
          <input type="date" name="date" required defaultValue={c.date} min={today} max={addDays(today, 90)} className="field" /></label>
        <label className="block"><span className="label">Getting here at</span>
          <select name="start" defaultValue={c.start} className="field">{starts.map((s) => <option key={s} value={s}>{clock(s)}</option>)}</select></label>
        <label className="block"><span className="label">Staying for</span>
          <select name="hours" defaultValue={c.hours} className="field">{lengths.map(([h, label]) => <option key={h} value={h}>{label} ({h} hours)</option>)}</select></label>
        <label className="block"><span className="label">Getting around</span>
          <select name="by" defaultValue={c.by} className="field">
            <option value="walk">On foot, downtown</option>
            <option value="car">By car, anywhere</option>
          </select></label>
      </div>
      <fieldset>
        <legend className="label">What do you feel like?</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map(([id, label]) => (
            <label key={id} className="chip cursor-pointer has-[:checked]:border-ink has-[:checked]:bg-bone has-[:checked]:font-semibold">
              <input type="checkbox" name="interest" value={id} defaultChecked={c.interest.includes(id)} className="size-4 accent-[#111111]" />{label}
            </label>
          ))}
        </div>
      </fieldset>
      {/* A new number each time the form is shown, so each new plan is a fresh draw. */}
      <input type="hidden" name="seed" value={newSeed()} />
      <button className="btn btn-primary"><Icon name="pin" />{c.seed ? "Try another plan" : "Plan my day"}</button>
    </form>
  );
}

function Stop({ s, n, swap }: { s: DayStop; n: number; swap: string }) {
  return (
    <li className="space-y-2">
      {s.travel && (
        <p className="meta flex items-center gap-2 pl-3"><span aria-hidden="true" className="h-6 w-px bg-edge" />{travelWords(s.travel)}</p>
      )}
      <article className={`card kind-card space-y-3 !p-4 sm:!p-5 ${TONE[s.interest] ?? ""}`}>
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-base font-semibold text-white">{n}</span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-lg font-semibold text-ink">{span(s)}</p>
            <h3 className="card-title">{s.type === "business" ? <Link href={`/businesses/${s.id}`} className="hover:underline">{s.name}</Link> : s.name}</h3>
            <p className="flex flex-wrap items-center gap-2">
              <span className="kind-tag">{s.slot}</span>
              <span className="text-sm capitalize text-muted">{[s.what, s.street].filter(Boolean).join(" · ")}</span>
            </p>
          </div>
        </div>
        {s.description && <p className="text-sm">{s.description}</p>}
        <ul className="space-y-1 text-sm">
          <li>{s.type === "place" ? "It's outdoors and has no listed hours, so we only suggest it in the daytime." : s.hours ? `Hours that day: ${clockRanges(s.hours)}` : "Its hours show it's open."}{s.special_note ? ` (${s.special_note})` : ""}</li>
          {s.hours_note && <li><span className="tag tag-yellow">Owner&apos;s note</span> {s.hours_note}</li>}
          {s.call_first && <li><span className="tag tag-yellow">Call first</span> They haven&apos;t said what their hours are on this date.{s.phone && <> <a href={`tel:${s.phone}`} className="link">{s.phone}</a></>}</li>}
          {s.step_free && ACCESS[s.step_free] && <li className="text-muted">{ACCESS[s.step_free]}</li>}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <p className="meta">{whyPicked(s)}</p>
          <Link href={`/day?${swap}`} scroll={false} className="chip" aria-label={`Try somewhere else instead of ${s.name}`}>Try somewhere else</Link>
        </div>
      </article>
    </li>
  );
}

function OnThatDay({ events }: { events: DayEvent[] }) {
  return (
    <section className="card space-y-3" aria-labelledby="on-that-day">
      <h2 id="on-that-day" className="section-title">What&apos;s on that day</h2>
      <p className="text-sm text-muted">We haven&apos;t added these to your stops. If one catches your eye, check its time and place.</p>
      <ul className="divide-y divide-line">
        {events.map((e) => (
          <li key={`${e.id}-${e.starts}`} className="space-y-1 py-3 first:pt-0 last:pb-0">
            <Link href={`/events/${e.id}`} className="font-medium text-ink hover:underline">{e.title}</Link>
            <p className="text-sm">{timeOnly(e.starts)}{e.ends && e.ends.slice(0, 10) === e.starts.slice(0, 10) ? ` to ${timeOnly(e.ends)}` : ""}{e.online ? " · Online" : e.place ? ` · ${e.place}` : ""}</p>
            <p className="flex flex-wrap gap-1.5">
              {e.during_visit && <span className="tag tag-blue">During your visit</span>}
              {STATUS[e.event_status] && <span className={`tag ${e.event_status === "cancelled" ? "tag-red" : "tag-yellow"}`}>{STATUS[e.event_status]}</span>}
              {e.is_free && <span className="tag tag-green">Free</span>}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function Day({ searchParams }: { searchParams: Promise<DaySearch> }) {
  const choices = readChoices(await searchParams, usualDate());
  const header = (
    <PageHeader eyebrow="Visiting, or just free for the day?" title="A day in Fergie">
      <p>Tell us when you&apos;re coming and what you feel like doing. We&apos;ll suggest where to go, in order, using each place&apos;s opening hours.</p>
    </PageHeader>
  );
  const rules = (
    <details className="empty !p-4 text-sm">
      <summary className="font-medium text-ink">How we pick your stops</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>We only send you to a business if its hours show it&apos;s open the whole time you&apos;d be there. If it hasn&apos;t shared hours, we don&apos;t guess.</li>
        <li>When several places would work, we pick one at random. Nobody can pay to be picked, and being popular or having a longer listing doesn&apos;t help. We try to mix it up, so you get different kinds of places first.</li>
        <li>If you&apos;re walking, we stay within 1.2 km of Market Square, and no walk is more than 900 m in a straight line. Choose &quot;By car&quot; to go farther.</li>
        <li>Travel times are a rough guess from the map. They aren&apos;t real routes.</li>
        <li>We skip errands like hardware and groceries, and places that only offer arts lessons. We suggest parks and trails between 8 a.m. and 5 p.m.</li>
        <li>The planner doesn&apos;t ask who you are or save your plan. Your choices are kept in the page&apos;s address.</li>
      </ul>
    </details>
  );

  if (!choices.seed) return <div className="space-y-8">{header}<Form c={choices} />{rules}</div>;

  const query = dayQuery(choices);
  // A shared link can outlive its date.
  if (choices.date < townToday() || choices.date > addDays(townToday(), 90)) {
    return (
      <div className="space-y-8">{header}
        <p className="empty" role="status">{choices.date < townToday() ? "That day has passed." : "That day is too far ahead."} Pick another day below.</p>
        <Form c={{ ...choices, date: usualDate(), seed: 0, skip: [] }} />{rules}
      </div>
    );
  }
  const plan = await serverApi<DayPlan>(`/day-plan?${query}`);
  const long = printDay(plan.date, { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="space-y-8">
      {header}
      <section className="space-y-5" aria-labelledby="your-day">
        <div className="space-y-1">
          <h2 id="your-day" className="section-title">Your {long}</h2>
          <p>{plan.stops.length} {plan.stops.length === 1 ? "stop" : "stops"} between {clock(plan.start)} and {clock(plan.ends)}, {plan.by === "walk" ? "on foot near downtown" : "by car"}.</p>
        </div>
        {plan.start_moved && <p className="empty !p-4 text-sm">That time has already gone by today, so we&apos;ve started your plan at {clock(plan.start)}.</p>}
        {plan.holiday && <p className="rounded-md bg-yellow-wash px-4 py-3 text-sm text-yellow-ink"><strong>This might be a holiday.</strong> A few places have special hours that day, so call before you head out.</p>}
        {!!plan.notices.length && (
          <details className="rounded-md border border-line bg-surface px-4 py-3 text-sm">
            <summary className="font-medium text-ink">Check before you go: {plan.notices.length} town {plan.notices.length === 1 ? "notice" : "notices"} for that day</summary>
            <ul className="mt-2 space-y-2">{plan.notices.map((n) => <li key={n.id}><Link href={`/notices/${n.id}`} className="link">{n.text}</Link></li>)}</ul>
          </details>
        )}
        <p className="rounded-md bg-yellow-wash px-4 py-3 text-sm text-yellow-ink"><strong>Fergie is a fictional town.</strong> The places are made up. We&apos;ve put them on a real map so you can picture the town.</p>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {plan.stops.length ? (
            <ol className="space-y-2" aria-label="Your stops in order">
              {plan.stops.map((s, i) => <Stop key={s.id} s={s} n={i + 1} swap={dayQuery({ ...choices, skip: [...choices.skip, s.id] })} />)}
            </ol>
          ) : (
            <div className="empty space-y-2">
              <p className="font-medium text-ink">We couldn&apos;t find anything that fits.</p>
              <p>Try coming earlier, picking another day, ticking a few more things, or going by car.</p>
            </div>
          )}
          <div className="space-y-6">
            {!!plan.stops.length && <PlanMap stops={plan.stops} />}
            {!!plan.events.length && <OnThatDay events={plan.events} />}
          </div>
        </div>

        {!!choices.skip.length && (
          <p className="text-sm">You&apos;ve passed on {choices.skip.length === 1 ? "1 place" : `${choices.skip.length} places`}. <Link href={`/day?${dayQuery({ ...choices, skip: [] })}`} scroll={false} className="link">{choices.skip.length === 1 ? "Bring it back" : "Bring them back"}</Link></p>
        )}
        {!!plan.unlisted.length && (
          <details className="empty !p-4 text-sm">
            <summary className="font-medium text-ink">{plan.unlisted.length} more you might like, but we don&apos;t know {plan.unlisted.length === 1 ? "its" : "their"} hours</summary>
            <p className="mt-2">They could be open. Check before you go.</p>
            <ul className="mt-2 space-y-1">{plan.unlisted.map((u) => <li key={u.id}><Link href={`/businesses/${u.id}`} className="link">{u.name}</Link>{u.what ? ` · ${u.what}` : ""}{u.phone && <> · <a href={`tel:${u.phone}`} className="link">{u.phone}</a></>}</li>)}</ul>
          </details>
        )}
        <p className="text-sm text-muted">Hours can change. Each business page shows where its information came from.</p>

        <div className="space-y-3 border-t border-line pt-5">
          <h2 className="section-title">Take it with you</h2>
          <p><Link href={`/day/print?${query}`} className="btn btn-secondary">Print this plan</Link></p>
          <ShareButton title={`A day in Fergie: ${long}`} query={query} />
          <p className="meta">Your link remembers what you picked. If a place changes its hours, the plan may change too.</p>
        </div>
      </section>

      <section className="space-y-4" aria-labelledby="again">
        <h2 id="again" className="section-title">Want something different?</h2>
        <Form c={choices} />
        {rules}
      </section>
    </div>
  );
}

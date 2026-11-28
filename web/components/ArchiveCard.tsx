import Link from "next/link";

import { Compare } from "@/components/QueueCard";
import { dateTime } from "@/lib/format";
import { askFor, eventFieldName, eventValue, fieldName, outcomeFor, readable, WITHHELD, type Item } from "@/lib/queue";

/** Something that has had its answer: what it was on the left, what was decided on the right. Nothing to press. */
export function ArchiveCard({ it, organizers }: { it: Item; organizers: Record<string, string> }) {
  const ask = askFor(it);
  const outcome = outcomeFor(it);
  const reply = it.kind === "reported_reply";
  const facts = it.context?.facts?.filter((f) => f.value !== null && f.value !== "") ?? [];
  // For these two, what's on record is the admin's own note, not what was sent in.
  const noteOnRecord = reply || it.kind === "claim";
  const listing = it.id.startsWith("event:");
  const text = noteOnRecord ? null : it.details;
  const hasWords = !!(it.snapshot || it.reasons || it.field || text || it.proposed || it.preview?.length || it.withheld);

  return (
    <article className="card grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-7">
      <div className="min-w-0 space-y-3">
        <p><span className="tag tag-plain">{ask.tag}</span></p>
        <h2 className="card-title">{ask.question}</h2>
        <p className="text-sm text-muted">
          {listing ? "Came with the events listing" : `${reply ? "Reported by" : it.kind === "appeal" ? "Appealed by" : "Sent by"} ${it.submitted_by_name} on ${dateTime(it.submitted)}`}
        </p>
        {hasWords && (
          <div className="space-y-2 rounded-r-lg border-l-4 border-edge bg-bone px-4 py-3">
            {it.withheld && <p className="text-sm text-ink">{WITHHELD[it.withheld]}</p>}
            {it.snapshot && <blockquote className="whitespace-pre-line text-lg text-ink">&ldquo;{it.snapshot}&rdquo;</blockquote>}
            {it.reasons && <p className="text-sm text-ink"><strong>Reported as:</strong> {Object.keys(it.reasons).join(", ").replace(/_/g, " ")}</p>}
            {it.field && <p className="text-sm text-ink"><strong>About:</strong> {fieldName(it.field)}</p>}
            {text && <p className="whitespace-pre-line text-base text-ink">{text}</p>}
            {it.proposed && <Compare rows={Object.entries(it.proposed).map(([field, v]) => ({ field, old: null, new: v }))} name={fieldName} show={readable} hasOld={false} />}
            {!!it.preview?.length && <Compare rows={it.preview} name={eventFieldName} show={(k, v) => eventValue(k, v, organizers)} hasOld={it.action === "edit"} />}
          </div>
        )}
        {facts.length > 0 && (
          <dl className="divide-y divide-line rounded-md border border-line px-3 text-sm">
            {facts.map((f) => (
              <div key={f.label} className="grid gap-1 py-2 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
                <dt className="text-muted">{f.label}</dt>
                <dd className="min-w-0 whitespace-pre-line break-words text-ink">{readable(f.field ?? "", f.value)}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {it.context?.link && <Link href={it.context.link.href} className="link">{it.context.link.label}</Link>}
          {it.post_id && <Link href={`/board/${it.post_id}`} className="link">Open the post</Link>}
          {it.business_id && <Link href={`/businesses/${it.business_id}`} className="link">Open {it.business_name ?? "the business"}</Link>}
          {/* A turned-down new event never got a page. */}
          {it.event_id && !reply && !(it.status === "rejected" && it.action === "create") && <Link href={`/events/${it.event_id}`} className="link">Open the event</Link>}
        </p>
      </div>

      <section className="min-w-0 space-y-3 lg:border-l lg:border-line lg:pl-7">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">What was decided</h3>
        <p><span className={`tag ${reply ? (outcome.yes ? "tag-red" : "tag-green") : outcome.yes ? "tag-green" : "tag-red"}`}>{outcome.label}</span></p>
        <p className="text-sm text-ink">
          Decided{it.decided_by ? ` by ${it.decided_by}` : ""}{it.decided ? ` on ${dateTime(it.decided)}` : ". No date is on record."}
        </p>
        {it.checked_how && <p className="text-sm text-ink"><strong>How ownership was checked:</strong> {it.checked_how}</p>}
        {it.decision_reason && <p className="text-sm text-ink"><strong>Reason:</strong> {it.decision_reason}</p>}
        {noteOnRecord && it.details && <p className="text-sm text-muted">Note on record: {it.details}</p>}
        {it.appeal_waiting && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm text-yellow-ink"><strong>An appeal is waiting.</strong> <Link href={`/admin/queue/appeals#appeal:${it.id}`} className="link">Answer it under Appeals</Link>.</p>}
      </section>
    </article>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { FixFields } from "@/components/FixFields";
import { ReasonStep } from "@/components/ReasonStep";
import { askFor, eventFieldName, eventValue, fieldName, readable, readerOf, waiting, WITHHELD, type Change, type Fact, type Item } from "@/lib/queue";

/** A heading for one of the card's three parts, so each is easy to find. */
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</h3>
      {children}
    </section>
  );
}

/** What's there now beside what's being asked for. */
export function Compare({ rows, name, show, hasOld }: { rows: Change[]; name: (k: string) => string; show: (k: string, v: unknown) => string; hasOld: boolean }) {
  return (
    <dl className="space-y-2">
      {rows.map((c) => (
        <div key={c.field} className="rounded-md bg-surface px-3 py-2">
          <dt className="text-sm font-medium text-ink first-letter:uppercase">{name(c.field)}</dt>
          <dd className={`grid gap-2 pt-1 text-sm ${hasOld ? "sm:grid-cols-2" : ""}`}>
            {hasOld && <span className="min-w-0 break-words"><span className="block text-xs text-muted">Now</span>{show(c.field, c.old)}</span>}
            <span className="min-w-0 break-words font-medium text-ink">
              {hasOld && <span className="block text-xs font-normal text-muted">Suggested</span>}
              {show(c.field, c.new)}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

const factValue = (f: Fact) => (f.field === "starts" || f.field === "ends" ? eventValue(f.field, f.value, {}) : readable(f.field ?? "", f.value));

/** One item, in the order an admin works: what's being decided, what to compare it with, then the choice.
 *  `spread` lays the evidence and the choice side by side on wide screens. */
export function QueueCard({ it, onDone, organizers, spread }: {
  it: Item; onDone: (id: string, msg: string) => void; organizers: Record<string, string>; spread?: boolean;
}) {
  const ask = askFor(it);
  const age = waiting(it);
  const fixable = it.context?.fixable ?? [];
  // The reported field is chosen to start with, if it's one that can be fixed here.
  const reported = it.field === "address" ? "address.street" : it.field;
  const [fixField, setFixField] = useState(() => fixable.find((f) => f.field === reported)?.field ?? "");
  const [fixValue, setFixValue] = useState("");
  // The choice being finished: waiting for a reason, a second yes, or both.
  const [asking, setAsking] = useState<"approve" | "reject" | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const buttons = { approve: useRef<HTMLButtonElement>(null), reject: useRef<HTMLButtonElement>(null) };
  const backedOut = useRef<"approve" | "reject" | null>(null);
  // Backing out puts the focus where it was, once that button is on the page again.
  useEffect(() => {
    if (!asking && backedOut.current) { buttons[backedOut.current].current?.focus(); backedOut.current = null; }
  });
  const back = () => { backedOut.current = asking; setAsking(null); };
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const aboutEvent = !!it.event_id && (it.kind === "correction_flag" || it.kind === "removal_request");
  const fixesBusiness = it.kind === "correction_flag" && !aboutEvent;
  const fixing = fixable.find((f) => f.field === fixField);
  const newValue = fixValue.trim();
  const unchanged = !!fixing && newValue === String(fixing.current ?? "");
  // With no field chosen, accepting only records the report. A chosen field needs a new value.
  const approveChoice = !fixesBusiness ? ask.approve
    : !fixing ? { label: "Accept without changing", effect: "Records that the report is right. Nothing on the page changes." }
    : { ...ask.approve,
      // Closing a business needs the same pause here as it does for a removal request.
      confirm: fixing.field === "status" && newValue === "closed"
        ? `Everyone will see ${it.business_name ?? "this business"} as closed. You can't undo this from the queue.` : undefined };
  const approveBlocked = !!fixing && (!newValue || unchanged);
  const compare = it.context?.compare;
  // A new event has no page until it's published.
  const eventPage = !!it.event_id && it.kind !== "reported_reply" && !["create", "publish", "request"].includes(it.action ?? "");
  const facts = it.context?.facts?.filter((f) => f.value !== null && f.value !== "") ?? [];

  async function decide(decision: "approve" | "reject", reason?: { code: string; note: string }, check?: string) {
    setError(null);
    setBusy(true);
    const changes = fixesBusiness && decision === "approve" && fixing && newValue ? { [fixing.field]: newValue } : undefined;
    try {
      await api(`/admin/queue/${it.id}/decision`, { method: "POST",
        body: JSON.stringify({ decision, reason_code: reason?.code || null, reason: reason?.note || null, check: check || null, changes }) });
      onDone(it.id, `Done: ${(decision === "approve" ? approveChoice : ask.reject).label}. ${ask.question}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save the decision. Try again."); }
    finally { setBusy(false); }
  }

  async function reveal() {
    setError(null);
    try { setRevealed((await api<{ words: string }>(`/admin/appeals/${it.id.replace("appeal:", "")}/words`)).words); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't load the words. Try again."); }
  }

  const verb = it.kind === "reported_reply" ? "Reported by" : it.kind === "appeal" ? "Appealed by" : "Sent by";
  const sentBy = it.id.startsWith("event:") ? "Came with the events listing" : `${verb} ${it.submitted_by_name} on ${dateTime(it.submitted)}`;
  const picked = (decision: "approve" | "reject") => (decision === "approve" ? approveChoice : ask.reject);

  // Both choices look the same, so neither is the one the page seems to want.
  const choice = (decision: "approve" | "reject") => {
    const c = picked(decision);
    return (
      <div className="space-y-1.5 rounded-lg border border-line p-3">
        <button ref={buttons[decision]} disabled={busy || (decision === "approve" && approveBlocked)}
          onClick={() => (c.confirm || it.reason_options?.[decision] ? setAsking(decision) : decide(decision))}
          aria-describedby={`${it.id}-${decision}`} className="btn btn-secondary w-full justify-center !border-edge">{c.label}</button>
        <p id={`${it.id}-${decision}`} className="text-sm text-muted">{c.effect}</p>
      </div>
    );
  };

  return (
    <li id={it.id} className="card space-y-5">
      <div className="space-y-2">
        <p className="flex flex-wrap items-center gap-2">
          <span className="tag tag-blue">{ask.tag}</span>
          {it.urgent && <span className="tag tag-red">Urgent</span>}
          {it.overdue && <span className="tag tag-yellow" title={`Waiting more than ${it.target_days} days`}>Overdue</span>}
          {it.hold_reason && <span className="tag tag-yellow">Held: {it.hold_reason.replace(/_/g, " ")}</span>}
          <span className="text-sm text-muted">{age?.text}</span>
          {spread && <span className="text-sm text-muted"><span aria-hidden="true" className="hidden sm:inline">· </span>{sentBy}</span>}
        </p>
        <h2 className="card-title">{ask.question}</h2>
        {!spread && <p className="text-sm text-muted">{sentBy}</p>}
      </div>

      {it.note && <p className="rounded-md bg-blue-wash px-3 py-2 text-sm text-blue-ink">{it.note}</p>}
      {ask.note && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">{ask.note}</p>}
      {it.warning && <p className="rounded-md bg-red-wash px-3 py-2 text-sm font-medium text-red-ink">{it.warning}</p>}

      <div className={spread ? "grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-7" : "space-y-5"}>
      <div className="min-w-0 space-y-5">
      <Part title="What to review">
        <div className="space-y-3 rounded-r-lg border-l-4 border-yellow-ink bg-yellow-wash px-4 py-3">
          {it.can_reveal && (revealed === null
            ? <div className="space-y-2"><p className="text-sm text-ink">{WITHHELD.personal_info}</p>
              {!it.conflict && <button type="button" className="btn btn-secondary" onClick={reveal}>Show the removed words</button>}</div>
            : <blockquote className="whitespace-pre-line text-lg text-ink">&ldquo;{revealed}&rdquo;</blockquote>)}
          {it.kind === "appeal" && it.details && <p className="text-sm font-medium text-ink">The author&apos;s appeal:</p>}
          {it.snapshot && <blockquote className="whitespace-pre-line text-lg text-ink">&ldquo;{it.snapshot}&rdquo;</blockquote>}
          {it.edited_to && <p className="text-sm text-yellow-ink"><strong>Edited since this report.</strong> It now says: &ldquo;{it.edited_to}&rdquo;</p>}
          {it.reasons && <p className="text-sm text-ink"><strong>Reported as:</strong> {Object.keys(it.reasons).join(", ").replace(/_/g, " ")}</p>}
          {/* For a reported reply the quote says it all; its stored note only repeats the count. */}
          {it.details && it.kind !== "reported_reply" && <p className="whitespace-pre-line text-base text-ink">{it.details}</p>}
          {it.field && <p className="text-sm text-ink"><strong>About:</strong> {fieldName(it.field)}</p>}
          {compare?.length ? <Compare rows={compare} name={fieldName} show={readable} hasOld /> : null}
          {!compare && it.proposed && <Compare rows={Object.entries(it.proposed).map(([field, v]) => ({ field, old: null, new: v }))} name={fieldName} show={readable} hasOld={false} />}
          {!!it.preview?.length && <Compare rows={it.preview} name={eventFieldName} show={(k, v) => eventValue(k, v, organizers)} hasOld={it.action === "edit"} />}
          {it.revised && <p className="rounded-md bg-blue-wash px-3 py-2 text-sm text-blue-ink">The sender changed this request {it.revisions === 1 ? "once" : `${it.revisions} times`}, last on {it.revised.replace("T", " ")}. You&apos;re seeing the latest version.</p>}
          {it.suggested && <p className="text-sm text-yellow-ink">Sent by someone who may not run this organizer.</p>}
        </div>
      </Part>

      {(facts.length > 0 || it.context?.link || it.business_id || eventPage) && (
        <Part title="Compare with">
          {facts.length > 0 && (
            <dl className="divide-y divide-line rounded-md border border-line bg-bone px-3 text-sm">
              {facts.map((f) => (
                <div key={f.label} className={`grid gap-1 py-2 ${spread ? "sm:grid-cols-[8.5rem_minmax(0,1fr)]" : "sm:grid-cols-[13rem_minmax(0,1fr)]"}`}>
                  <dt className="text-muted">{f.label}</dt>
                  <dd className="min-w-0 whitespace-pre-line break-words font-medium text-ink">{factValue(f)}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {it.context?.link && <Link href={it.context.link.href} className="link">{it.context.link.label}</Link>}
            {it.business_id && <Link href={`/businesses/${it.business_id}`} className="link">Open {it.business_name ?? "the business"}</Link>}
            {eventPage && <Link href={`/events/${it.event_id}`} className="link">Open the event</Link>}
            {aboutEvent && it.kind === "correction_flag" && <Link href={`/events/${it.event_id}/edit`} className="link">Open its edit page</Link>}
          </p>
        </Part>
      )}

      </div>
      <div className={spread ? "min-w-0 lg:border-l lg:border-line lg:pl-7" : ""}>
      <Part title="Your decision">
        {it.kind === "event" && !it.action && <Link href={`/events/new?request=${it.id}`} className="btn btn-secondary">Create the event from this request</Link>}
        {fixesBusiness && !it.conflict && (
          <FixFields id={it.id} options={fixable} field={fixField} value={fixValue} unchanged={unchanged}
            onField={(f) => { setFixField(f); setFixValue(""); setAsking(null); }}
            onValue={(v) => { setFixValue(v); setAsking(null); }} />
        )}
        {it.conflict ? <p className="rounded-lg border border-edge bg-bone p-3 text-sm text-ink"><strong>You can&apos;t decide this one.</strong> {it.conflict}</p>
          : asking ? (
            <ReasonStep key={asking} id={it.id} label={picked(asking).label} confirm={picked(asking).confirm} options={it.reason_options?.[asking] ?? null}
              checks={asking === "approve" ? it.check_options : undefined}
              reader={readerOf(it, asking)} busy={busy} onBack={back} onYes={(reason, check) => decide(asking, reason, check)} />
          ) : <div className="grid gap-3 sm:grid-cols-2">{choice("approve")}{choice("reject")}</div>}
        {error && <p role="alert" className="rounded-md bg-red-wash px-3 py-2 text-sm text-red-ink">{error}</p>}
      </Part>
      </div>
      </div>
    </li>
  );
}

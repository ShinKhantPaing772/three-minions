"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { FixFields } from "@/components/FixFields";
import { askFor, eventFieldName, eventValue, fieldName, readable, waiting, type Change, type Fact, type Item } from "@/lib/queue";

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
  const [reason, setReason] = useState("");
  const fixable = it.context?.fixable ?? [];
  // The reported field is chosen to start with, if it's one that can be fixed here.
  const reported = it.field === "address" ? "address.street" : it.field;
  const [fixField, setFixField] = useState(() => fixable.find((f) => f.field === reported)?.field ?? "");
  const [fixValue, setFixValue] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const goBack = useRef<HTMLButtonElement>(null);
  const approveButton = useRef<HTMLButtonElement>(null);
  const backedOut = useRef(false);
  // The safe answer gets the focus, so pressing Enter twice can't confirm by accident.
  // Backing out puts it back where it was, once that button is on the page again.
  useEffect(() => {
    if (confirming) goBack.current?.focus();
    else if (backedOut.current) { backedOut.current = false; approveButton.current?.focus(); }
  }, [confirming]);
  const back = () => { backedOut.current = true; setConfirming(null); };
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

  async function decide(decision: "approve" | "reject") {
    setError(null);
    setBusy(true);
    const changes = fixesBusiness && decision === "approve" && fixing && newValue ? { [fixing.field]: newValue } : undefined;
    try {
      await api(`/admin/queue/${it.id}/decision`, { method: "POST", body: JSON.stringify({ decision, reason: reason || null, changes }) });
      onDone(it.id, `Done: ${(decision === "approve" ? approveChoice : ask.reject).label}. ${ask.question}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save the decision. Try again."); }
    finally { setBusy(false); }
  }

  const sentBy = it.id.startsWith("event:") ? "Came with the events listing" : `${it.kind === "reported_reply" ? "Reported by" : "Sent by"} ${it.submitted_by_name} on ${dateTime(it.submitted)}`;

  const why = (
    <p id={`why-${it.id}`} className="text-sm text-muted">
      {it.id.startsWith("event:") ? "Nobody is sent this reason."
        : it.submitted_by ? `The person who sent this sees your reason only if you choose “${ask.reject.label}”.`
          : "Sent without signing in, so they won't see this reason. It's kept on record."}
    </p>
  );

  const choice = (decision: "approve" | "reject") => {
    const approving = decision === "approve";
    const c = approving ? approveChoice : ask.reject;
    return (
      <div className="space-y-1.5 rounded-lg border border-line p-3">
        <button ref={approving ? approveButton : undefined} disabled={busy || (approving && approveBlocked)}
          onClick={() => (c.confirm ? setConfirming(c.confirm) : decide(decision))} aria-describedby={`${it.id}-${decision}`}
          className={`btn w-full justify-center ${decision === "approve" ? "btn-primary" : "btn-secondary"}`}>{c.label}</button>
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
          {it.hold_reason && <span className="tag tag-yellow">Held: {it.hold_reason.replace(/_/g, " ")}</span>}
          <span className="text-sm text-muted">{age?.text}</span>
          {spread && <span className="text-sm text-muted"><span aria-hidden="true" className="hidden sm:inline">· </span>{sentBy}</span>}
        </p>
        <h2 className="card-title">{ask.question}</h2>
        {!spread && <p className="text-sm text-muted">{sentBy}</p>}
      </div>

      {ask.note && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">{ask.note}</p>}
      {it.warning && <p className="rounded-md bg-red-wash px-3 py-2 text-sm font-medium text-red-ink">{it.warning}</p>}

      <div className={spread ? "grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-7" : "space-y-5"}>
      <div className="min-w-0 space-y-5">
      <Part title="What to review">
        <div className="space-y-3 rounded-r-lg border-l-4 border-yellow-ink bg-yellow-wash px-4 py-3">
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
        {fixesBusiness && (
          <FixFields id={it.id} options={fixable} field={fixField} value={fixValue} unchanged={unchanged}
            onField={(f) => { setFixField(f); setFixValue(""); setConfirming(null); }}
            onValue={(v) => { setFixValue(v); setConfirming(null); }} />
        )}
        <input aria-label="Reason" aria-describedby={`why-${it.id}`} placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} className="field" />
        {!spread && why}
        {confirming ? (
          <div role="alertdialog" aria-labelledby={`${it.id}-sure`} aria-describedby={`${it.id}-what`} className="drop space-y-3 rounded-lg border-2 border-ink p-4"
            onKeyDown={(e) => { if (e.key === "Escape") back(); }}>
            <p id={`${it.id}-sure`} className="font-medium text-ink">Are you sure?</p>
            <p id={`${it.id}-what`} className="text-sm text-ink">{confirming}</p>
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => decide("approve")} className="btn btn-primary">{busy ? "Saving…" : `Yes, ${approveChoice.label.toLowerCase()}`}</button>
              <button ref={goBack} type="button" disabled={busy} className="btn btn-secondary" onClick={back}>Go back</button>
            </div>
          </div>
        ) : <div className="grid gap-3 sm:grid-cols-2">{choice("approve")}{choice("reject")}</div>}
        {spread && why}
        {error && <p role="alert" className="rounded-md bg-red-wash px-3 py-2 text-sm text-red-ink">{error}</p>}
      </Part>
      </div>
      </div>
    </li>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { RoleGate } from "@/components/RoleGate";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";

type Item = { id: string; kind: string; submitted: string; submitted_by?: string | null; submitted_by_name: string; details?: string; title?: string;
  business_id?: string; business_name?: string; proposed?: Record<string, unknown>; field?: string; snapshot?: string;
  reasons?: Record<string, number>; hold_reason?: string; warning?: string };

const KIND_LABEL: Record<string, string> = { board_post: "Board post", claim: "Business claim", edit: "Suggested edit",
  correction_flag: "Reported mistake", removal_request: "Removal request", reported_reply: "Reported reply",
  event: "Event", creator_work: "Creator work" };
const APPROVE_LABEL: Record<string, string> = { board_post: "Publish", claim: "Verify owner", edit: "Apply edit",
  correction_flag: "Apply fix", removal_request: "Mark closed", reported_reply: "Remove reply", event: "Approve request", creator_work: "Approve request" };
// Approving these records the decision only. Say so before the admin presses the button.
const RECORD_ONLY: Record<string, string> = {
  event: "Approving records your decision. It does not put the event on the Events page, and the site has no tool for adding events yet.",
  creator_work: "Approving records your decision. It does not publish the work anywhere on the site yet.",
};
const FIELD_NAMES: Record<string, string> = { hours: "Opening hours", hours_note: "Hours note", booking_url: "Booking link", hours_exceptions: "Holiday and special hours", price_level: "Price level" };
const DAY_NAMES: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const fieldName = (k: string) => { const [top, sub] = k.split("."); const name = FIELD_NAMES[top] ?? top.replace(/_/g, " "); return sub ? `${name}: ${DAY_NAMES[sub] ?? sub.replace(/_/g, " ")}` : name; };

/** A suggested value in words, whatever shape it has. */
function readable(key: string, v: unknown): string {
  if (v === null || v === "") return "(removed)";
  if (Array.isArray(v)) {
    if (!v.length) return key.startsWith("hours") ? "Closed" : "(none)";
    if (v.every((x) => Array.isArray(x) && x.length === 2)) return (v as string[][]).map(([o, c]) => `${o}–${c}`).join(", ");
    return v.map((x) => readable(key, x)).join(", ");
  }
  if (typeof v === "object") return Object.entries(v as object).map(([k, x]) => `${DAY_NAMES[k] ?? k.replace(/_/g, " ")}: ${readable(`${key}.${k}`, x)}`).join("; ");
  return String(v);
}
const REJECT_LABEL: Record<string, string> = { reported_reply: "Keep reply", correction_flag: "No change needed" };

function Card({ it, onDone }: { it: Item; onDone: (id: string, msg: string) => void }) {
  const [reason, setReason] = useState("");
  const [fixField, setFixField] = useState(it.field ?? "");
  const [fixValue, setFixValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function decide(decision: "approve" | "reject") {
    setError(null);
    setBusy(true);
    const changes = it.kind === "correction_flag" && decision === "approve" && fixField && fixValue ? { [fixField]: fixValue } : undefined;
    try {
      const r = await api<{ status: string }>(`/admin/queue/${it.id}/decision`, { method: "POST", body: JSON.stringify({ decision, reason: reason || null, changes }) });
      onDone(it.id, `${KIND_LABEL[it.kind] ?? it.kind}: ${r.status}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save the decision. Try again."); }
    finally { setBusy(false); }
  }

  return (
    <li className="card space-y-3">
      <p className="flex flex-wrap gap-2">
        <span className="tag tag-blue">{KIND_LABEL[it.kind] ?? it.kind}</span>
        {it.hold_reason && <span className="tag tag-yellow">held: {it.hold_reason.replace(/_/g, " ")}</span>}
      </p>
      {it.title && <p className="card-title">{it.title}</p>}
      {it.business_name && <p className="card-title"><Link href={`/businesses/${it.business_id}`} className="link">{it.business_name}</Link></p>}
      {it.details && <p className="text-sm whitespace-pre-line">{it.details}</p>}
      {it.snapshot && <blockquote className="border-l border-edge pl-3 text-sm">&ldquo;{it.snapshot}&rdquo;</blockquote>}
      {it.reasons && <p className="meta">Reported as: {Object.keys(it.reasons).join(", ").replace(/_/g, " ")}</p>}
      {it.proposed && (
        <dl className="divide-y divide-line rounded-md border border-line bg-bone px-3 text-sm">
          {Object.entries(it.proposed).map(([k, v]) => (
            <div key={k} className="grid gap-1 py-2 sm:grid-cols-[11rem_1fr]">
              <dt className="text-muted first-letter:uppercase">{fieldName(k)}</dt>
              <dd className="min-w-0 break-words text-ink">{readable(k, v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {RECORD_ONLY[it.kind] && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm text-yellow-ink">{RECORD_ONLY[it.kind]}</p>}
      {it.warning && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm text-yellow-ink">{it.warning}</p>}
      <p className="meta">From {it.submitted_by_name} · {dateTime(it.submitted)}</p>
      {it.kind === "correction_flag" && (
        <div className="flex flex-wrap gap-2 text-sm">
          <input aria-label="Field to fix" placeholder="field, e.g. phone" value={fixField} onChange={(e) => setFixField(e.target.value)} className="field sm:!w-auto sm:flex-1" />
          <input aria-label="Correct value" placeholder="correct value" value={fixValue} onChange={(e) => setFixValue(e.target.value)} className="field sm:!w-auto sm:flex-1" />
        </div>
      )}
      <div className="space-y-1">
        <input aria-label="Reason" aria-describedby={`why-${it.id}`} placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)}
          className="field" />
        <p id={`why-${it.id}`} className="meta">
          {it.submitted_by ? `The person who sent this sees your reason only if you choose "${REJECT_LABEL[it.kind] ?? "Reject"}".`
            : "Sent without signing in, so they won't see this reason. It's kept on record."}
        </p>
      </div>
      <div className="flex gap-2">
        <button disabled={busy} onClick={() => decide("approve")} className="btn btn-primary">{APPROVE_LABEL[it.kind] ?? "Approve"}</button>
        <button disabled={busy} onClick={() => decide("reject")} className="btn btn-secondary">{REJECT_LABEL[it.kind] ?? "Reject"}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-ink">{error}</p>}
    </li>
  );
}

function Queue() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [kind, setKind] = useState<string>("");
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<Item[]>(`/admin/queue${kind ? `?kind=${kind}` : ""}`).then(setItems).catch((e) => setError(e.message));
  }, [kind]);
  useEffect(load, [load]);

  if (error) return <p role="alert" className="empty">{error} <button className="link" onClick={() => { setError(null); load(); }}>Retry</button></p>;
  if (!items) return <p className="meta">Loading the queue…</p>;
  const counts = items.reduce<Record<string, number>>((a, i) => ({ ...a, [i.kind]: (a[i.kind] ?? 0) + 1 }), {});
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader eyebrow="Admin" title="Review queue">
        <p>Everything waits here except a verified owner&apos;s edits to their own business.</p>
      </PageHeader>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setKind("")} aria-pressed={!kind} className={`chip ${!kind ? "chip-on" : ""}`}>All {kind ? "" : items.length}</button>
        {Object.keys(KIND_LABEL).map((k) => (
          <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} className={`chip ${kind === k ? "chip-on" : ""}`}>
            {KIND_LABEL[k]} {!kind && counts[k] ? counts[k] : ""}
          </button>
        ))}
      </div>
      {log.length > 0 && <p role="status" className="rounded-md bg-green-wash px-3 py-2 text-sm text-green-ink">{log[0]}</p>}
      {items.length === 0 ? <p className="empty">Nothing waiting. Nice work.</p> : (
        <ul className="space-y-3">
          {items.map((it) => <Card key={it.id} it={it} onDone={(id, msg) => { setItems(items.filter((x) => x.id !== id)); setLog([msg, ...log]); }} />)}
        </ul>
      )}
    </div>
  );
}

export default function QueuePage() {
  return <RoleGate allow={(u) => u.is_admin}><Queue /></RoleGate>;
}

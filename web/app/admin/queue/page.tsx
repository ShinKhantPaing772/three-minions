"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { RoleGate } from "@/components/RoleGate";
import { api } from "@/lib/api";

type Item = { id: string; kind: string; submitted: string; submitted_by_name: string; details?: string; title?: string;
  business_id?: string; business_name?: string; proposed?: Record<string, unknown>; field?: string; snapshot?: string;
  reasons?: Record<string, number>; hold_reason?: string; warning?: string };

const KIND_LABEL: Record<string, string> = { board_post: "Board post", claim: "Business claim", edit: "Suggested edit",
  correction_flag: "Reported mistake", removal_request: "Removal request", reported_reply: "Reported reply",
  event: "Event", creator_work: "Creator work" };
const APPROVE_LABEL: Record<string, string> = { board_post: "Publish", claim: "Verify owner", edit: "Apply edit",
  correction_flag: "Apply fix", removal_request: "Mark closed", reported_reply: "Remove reply", event: "Approve", creator_work: "Approve" };
const REJECT_LABEL: Record<string, string> = { reported_reply: "Keep reply", correction_flag: "No change needed" };

function Card({ it, onDone }: { it: Item; onDone: (id: string, msg: string) => void }) {
  const [reason, setReason] = useState("");
  const [fixField, setFixField] = useState(it.field ?? "");
  const [fixValue, setFixValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approve" | "reject") {
    setError(null);
    const changes = it.kind === "correction_flag" && decision === "approve" && fixField && fixValue ? { [fixField]: fixValue } : undefined;
    try {
      const r = await api<{ status: string }>(`/admin/queue/${it.id}/decision`, { method: "POST", body: JSON.stringify({ decision, reason: reason || null, changes }) });
      onDone(it.id, `${KIND_LABEL[it.kind] ?? it.kind}: ${r.status}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save the decision"); }
  }

  return (
    <li className="rounded-lg border border-black/10 dark:border-white/15 p-4 space-y-2">
      <p className="text-xs uppercase tracking-wide opacity-60">{KIND_LABEL[it.kind] ?? it.kind}{it.hold_reason ? ` · held: ${it.hold_reason.replace(/_/g, " ")}` : ""}</p>
      {it.title && <p className="font-medium">{it.title}</p>}
      {it.business_name && <p className="font-medium"><Link href={`/businesses/${it.business_id}`} className="underline">{it.business_name}</Link></p>}
      {it.details && <p className="text-sm whitespace-pre-line">{it.details}</p>}
      {it.snapshot && <blockquote className="text-sm border-l-2 pl-3">&ldquo;{it.snapshot}&rdquo;</blockquote>}
      {it.reasons && <p className="text-xs">Reported as: {Object.keys(it.reasons).join(", ").replace(/_/g, " ")}</p>}
      {it.proposed && <pre className="text-xs bg-black/5 dark:bg-white/10 rounded p-2 overflow-x-auto">{JSON.stringify(it.proposed, null, 2)}</pre>}
      {it.warning && <p className="text-sm text-amber-700 dark:text-amber-400">{it.warning}</p>}
      <p className="text-xs opacity-60">From {it.submitted_by_name} · {it.submitted?.replace("T", " ")}</p>
      {it.kind === "correction_flag" && (
        <div className="flex flex-wrap gap-2 text-sm">
          <input aria-label="Field to fix" placeholder="field, e.g. phone" value={fixField} onChange={(e) => setFixField(e.target.value)} className="rounded-md border px-2 py-1 bg-transparent" />
          <input aria-label="Correct value" placeholder="correct value" value={fixValue} onChange={(e) => setFixValue(e.target.value)} className="rounded-md border px-2 py-1 bg-transparent" />
        </div>
      )}
      <input aria-label="Reason (shown to the person if rejected)" placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)}
        className="w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-1.5 text-sm" />
      <div className="flex gap-2">
        <button onClick={() => decide("approve")} className="rounded-md bg-foreground text-background px-3 py-1.5 text-sm">{APPROVE_LABEL[it.kind] ?? "Approve"}</button>
        <button onClick={() => decide("reject")} className="rounded-md border px-3 py-1.5 text-sm">{REJECT_LABEL[it.kind] ?? "Reject"}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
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

  if (error) return <p role="alert">{error} <button className="underline" onClick={() => { setError(null); load(); }}>Retry</button></p>;
  if (!items) return <p className="opacity-70">Loading the queue…</p>;
  const counts = items.reduce<Record<string, number>>((a, i) => ({ ...a, [i.kind]: (a[i.kind] ?? 0) + 1 }), {});
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Review queue</h1>
      <p className="text-sm opacity-70">Everything waits here except a verified owner&apos;s edits to their own business.</p>
      <div className="flex flex-wrap gap-2 text-sm">
        <button onClick={() => setKind("")} className={`rounded-full border px-3 py-1 ${!kind ? "bg-foreground text-background" : ""}`}>All {kind ? "" : items.length}</button>
        {Object.keys(KIND_LABEL).map((k) => (
          <button key={k} onClick={() => setKind(k)} className={`rounded-full border px-3 py-1 ${kind === k ? "bg-foreground text-background" : ""}`}>
            {KIND_LABEL[k]} {!kind && counts[k] ? counts[k] : ""}
          </button>
        ))}
      </div>
      {log.length > 0 && <p role="status" className="text-sm">{log[0]}</p>}
      {items.length === 0 ? <p className="opacity-70">Nothing waiting. Nice work.</p> : (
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

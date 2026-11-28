"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { api } from "@/lib/api";
import type { Notice } from "@/lib/types";

import { useSession } from "./useSession";

type Area = { id: string; name: string; streets?: string[] };
type Fields = { text: string; severity: string; street: string; neighbourhood: string; starts: string; expires: string; resolved: string };

const nowLocal = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** A small "Edit" link for admins in the notices list. Everyone else sees nothing. */
export function NoticeEditLink({ id }: { id: string }) {
  const { session } = useSession();
  if (!session?.user.is_admin) return null;
  return <Link href={`/notices/${id}#edit`} className="link text-sm">Edit</Link>;
}

/**
 * Admins correct a notice here: wording, severity, where it is, when it ends, or that it's resolved.
 * The form is only shown to admins, and the API refuses everyone else (403).
 */
export function NoticeEditor({ notice, areas, severities }: { notice: Notice; areas: Area[]; severities: string[] }) {
  const { session } = useSession();
  const router = useRouter();
  const initial: Fields = { text: notice.text, severity: notice.severity, street: notice.street ?? "",
    neighbourhood: notice.neighbourhood ?? "", starts: notice.starts ?? "", expires: notice.expires ?? "", resolved: notice.resolved ?? "" };
  const [open, setOpen] = useState(() => typeof window !== "undefined" && window.location.hash === "#edit");
  const [f, setF] = useState<Fields>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!session?.user.is_admin) return null;

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => setF((now) => ({ ...now, [k]: v }));
  const streets = [...new Set(areas.flatMap((a) => a.streets ?? []))].sort();

  async function save(next: Fields) {
    const changed = Object.fromEntries(
      (Object.keys(next) as (keyof Fields)[])
        .filter((k) => next[k] !== initial[k])
        .map((k) => [k, ["starts", "expires", "resolved", "street", "neighbourhood"].includes(k) ? next[k].trim() || null : next[k].trim()]),
    );
    if (!Object.keys(changed).length) { setMsg({ ok: true, text: "Nothing to save." }); return; }
    setBusy(true);
    setMsg(null);
    try {
      await api(`/admin/notices/${notice.id}`, { method: "PATCH", body: JSON.stringify(changed) });
      setMsg({ ok: true, text: "Saved. The notice, the banner and the map show the change now." });
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't save. Try again." });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div id="edit" className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-edge p-4 text-sm">
        <span className="text-muted">You&apos;re signed in as an admin.</span>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>Edit this notice</button>
        {!notice.resolved && (
          <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => { const next = { ...f, resolved: nowLocal() }; setF(next); save(next); }}>Mark resolved now</button>
        )}
        {msg && <p role={msg.ok ? "status" : "alert"} className="w-full">{msg.text}</p>}
      </div>
    );
  }

  return (
    <form id="edit" className="card space-y-4" onSubmit={(e) => { e.preventDefault(); save(f); }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title">Edit notice</h2>
        <p className="meta">Admins only. Each change is recorded with who made it.</p>
      </div>
      <div>
        <label htmlFor="n-text" className="label">What residents need to know</label>
        <textarea id="n-text" required minLength={3} maxLength={600} rows={3} className="field" value={f.text} onChange={(e) => set("text", e.target.value)} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <label htmlFor="n-severity" className="label">Severity</label>
          <input id="n-severity" required maxLength={32} list="n-severities" className="field" value={f.severity} onChange={(e) => set("severity", e.target.value)} />
          <datalist id="n-severities">{severities.map((s) => <option key={s} value={s} />)}</datalist>
          <p className="meta mt-1">&quot;high&quot; makes it red on the map and in the list.</p>
        </div>
        <div>
          <label htmlFor="n-street" className="label">Street</label>
          <input id="n-street" maxLength={80} list="n-streets" className="field" value={f.street} onChange={(e) => set("street", e.target.value)} />
          <datalist id="n-streets">{streets.map((s) => <option key={s} value={s} />)}</datalist>
          <p className="meta mt-1">The map sign moves to this street.</p>
        </div>
        <div>
          <label htmlFor="n-area" className="label">Neighbourhood</label>
          <select id="n-area" className="field" value={f.neighbourhood} onChange={(e) => set("neighbourhood", e.target.value)}>
            <option value="">Not set</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            <option value="rural">Rural</option>
          </select>
        </div>
        <div>
          <label htmlFor="n-starts" className="label">Takes effect</label>
          <input id="n-starts" type="datetime-local" className="field" value={f.starts} onChange={(e) => set("starts", e.target.value)} />
          <p className="meta mt-1">A time still ahead lists it under &quot;Coming up&quot;. Leave empty for right away.</p>
        </div>
        <div>
          <label htmlFor="n-expires" className="label">Expected to end</label>
          <input id="n-expires" type="datetime-local" className="field" value={f.expires} onChange={(e) => set("expires", e.target.value)} />
        </div>
        <div>
          <label htmlFor="n-resolved" className="label">Resolved</label>
          <div className="flex min-w-0 gap-2">
            <input id="n-resolved" type="datetime-local" className="field min-w-0 flex-1" value={f.resolved} onChange={(e) => set("resolved", e.target.value)} />
            {f.resolved
              ? <button type="button" className="btn btn-secondary" onClick={() => set("resolved", "")}>Clear</button>
              : <button type="button" className="btn btn-secondary" onClick={() => set("resolved", nowLocal())}>Now</button>}
          </div>
          <p className="meta mt-1">A resolved notice leaves the banner and turns grey on the map.</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
        <button type="button" className="btn btn-secondary" onClick={() => { setF(initial); setOpen(false); setMsg(null); }}>Cancel</button>
        {msg && <p role={msg.ok ? "status" : "alert"} className="text-sm">{msg.text}</p>}
      </div>
    </form>
  );
}

const label = (kind: string) => { const s = kind.replace(/_/g, " "); return s[0].toUpperCase() + s.slice(1); };

/** Admins post a notice now or schedule one for later. Hidden from everyone else; the API refuses them too. */
export function NewNotice({ kinds, areas }: { kinds: string[]; areas: Area[] }) {
  const { session } = useSession();
  const router = useRouter();
  const blank = { kind: kinds[0] ?? "road_closure", text: "", severity: "", street: "", neighbourhood: "", starts: "", expires: "" };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!session?.user.is_admin) return null;
  const set = (k: keyof typeof blank, v: string) => setF((now) => ({ ...now, [k]: v }));
  const streets = [...new Set(areas.flatMap((a) => a.streets ?? []))].sort();

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-edge p-4 text-sm">
        <span className="text-muted">You&apos;re signed in as an admin.</span>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>Post or schedule a notice</button>
      </div>
    );
  }

  return (
    <form className="card space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (f.expires && f.expires <= (f.starts || nowLocal())) { setErr("The end has to be after it takes effect."); return; }
      setBusy(true);
      setErr(null);
      const orNull = (v: string) => v.trim() || null;
      try {
        const made = await api<{ id: string }>("/admin/notices", { method: "POST", body: JSON.stringify({
          kind: f.kind, text: f.text.trim(), severity: f.severity.trim(), street: orNull(f.street), neighbourhood: orNull(f.neighbourhood),
          starts: orNull(f.starts), expires: orNull(f.expires) }) });
        router.push(`/notices/${made.id}`);
      } catch (x) {
        setErr(x instanceof Error ? x.message : "Couldn't post it. Try again.");
        setBusy(false);
      }
    }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title">New notice</h2>
        <p className="meta">Admins only. Set a start time ahead to schedule it.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <label htmlFor="new-kind" className="label">Kind</label>
          <select id="new-kind" className="field" value={f.kind} onChange={(e) => set("kind", e.target.value)}>
            {kinds.map((k) => <option key={k} value={k}>{label(k)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="new-severity" className="label">Severity</label>
          <input id="new-severity" required maxLength={32} className="field" value={f.severity} onChange={(e) => set("severity", e.target.value)} placeholder="e.g. full, lane, high" />
        </div>
      </div>
      <div>
        <label htmlFor="new-text" className="label">What residents need to know</label>
        <textarea id="new-text" required minLength={3} maxLength={600} rows={3} className="field" value={f.text} onChange={(e) => set("text", e.target.value)} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <label htmlFor="new-street" className="label">Street</label>
          <input id="new-street" maxLength={80} list="new-streets" className="field" value={f.street} onChange={(e) => set("street", e.target.value)} />
          <datalist id="new-streets">{streets.map((s) => <option key={s} value={s} />)}</datalist>
          <p className="meta mt-1">Places the sign on the map.</p>
        </div>
        <div>
          <label htmlFor="new-area" className="label">Neighbourhood</label>
          <select id="new-area" className="field" value={f.neighbourhood} onChange={(e) => set("neighbourhood", e.target.value)}>
            <option value="">Not set</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            <option value="rural">Rural</option>
          </select>
        </div>
        <div>
          <label htmlFor="new-starts" className="label">Takes effect</label>
          <input id="new-starts" type="datetime-local" className="field" value={f.starts} onChange={(e) => set("starts", e.target.value)} />
          <p className="meta mt-1">Empty means right away.</p>
        </div>
        <div>
          <label htmlFor="new-expires" className="label">Expected to end</label>
          <input id="new-expires" type="datetime-local" className="field" value={f.expires} onChange={(e) => set("expires", e.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Posting…" : f.starts && f.starts > nowLocal() ? "Schedule notice" : "Post notice"}</button>
        <button type="button" className="btn btn-secondary" onClick={() => { setF(blank); setOpen(false); setErr(null); }}>Cancel</button>
        {err && <p role="alert" className="text-sm">{err}</p>}
      </div>
    </form>
  );
}

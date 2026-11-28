"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";

import { AMENITY_LABELS, attributeChanges, keepOnePerFact, offered } from "@/lib/amenities";
import { api } from "@/lib/api";

import { FeaturePicker } from "./FeaturePicker";
import { HoursEditor, sameWeek, toWeek, type Week } from "./HoursEditor";
import { useSession } from "./useSession";

/** What the owner can change in place, as it is now on the page. */
export type Editable = {
  description: string | null; phone: string | null; website: string | null; booking_url: string | null;
  hours_note: string | null; hours: Week | null; owner_text: string | null; attributes: Record<string, unknown> | null;
};
const TEXTS = ["description", "phone", "website", "booking_url", "hours_note", "owner_text"] as const;
type Text = (typeof TEXTS)[number];
type Draft = Record<Text, string> & { hours: Week | null; amenities: string[] };

type Ctx = {
  canEdit: boolean; editing: boolean; draft: Draft; busy: boolean; msg: { ok: boolean; text: string } | null;
  set: <K extends keyof Draft>(k: K, v: Draft[K]) => void; start: () => void; cancel: () => void; save: () => void;
};
const EditContext = createContext<Ctx | null>(null);
export const useBusinessEdit = () => useContext(EditContext);

const toDraft = (now: Editable): Draft => ({
  ...Object.fromEntries(TEXTS.map((k) => [k, now[k] ?? ""])) as Record<Text, string>,
  // null until the owner chooses to add hours, so unknown hours are never saved as "closed all week".
  hours: now.hours ? toWeek(now.hours) : null,
  amenities: offered(now.attributes),
});

/** Every change the draft makes, in the shape PATCH /businesses/{id} takes. Emptying a field clears it. */
function changesFrom(now: Editable, d: Draft): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  for (const k of TEXTS) {
    if (k === "owner_text") continue;
    const next = d[k].trim();
    if (next !== (now[k] ?? "")) changes[k] = next || null;
  }
  const note = d.owner_text.trim();
  if (note !== (now.owner_text ?? "")) changes.owner_content = note ? { text: note } : null;
  if (d.hours && (!now.hours || !sameWeek(d.hours, now.hours))) changes.hours = d.hours;
  Object.assign(changes, attributeChanges(offered(now.attributes), d.amenities));
  return changes;
}

/**
 * Wraps a business page. A verified owner who chooses "Edit this page" changes the cards where they
 * are. One save sends everything; the server applies it through apply_changes() and checks it again.
 */
export function BusinessEditProvider({ id, now, children }: { id: string; now: Editable; children: React.ReactNode }) {
  const { session } = useSession();
  const router = useRouter();
  const canEdit = !!session?.user.owned_businesses.includes(id);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => toDraft(now));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Ctx["msg"]>(null);

  // Signing out, or into an account that doesn't own this page, ends editing.
  useEffect(() => { if (!canEdit) setEditing(false); }, [canEdit]);

  const value: Ctx = {
    canEdit, editing, draft, busy, msg,
    set: (k, v) => setDraft((d) => ({ ...d, [k]: v })),
    start: () => { setDraft(toDraft(now)); setMsg(null); setEditing(true); },
    cancel: () => { setEditing(false); setMsg(null); },
    save: async () => {
      const changes = changesFrom(now, draft);
      if (!Object.keys(changes).length) { setMsg({ ok: true, text: "Nothing has changed yet." }); return; }
      setBusy(true);
      setMsg(null);
      try {
        await api(`/businesses/${id}`, { method: "PATCH", body: JSON.stringify({ changes }) });
        setEditing(false);
        setMsg({ ok: true, text: "Saved. Your page is updated." });
        router.refresh();
      } catch (e) {
        setMsg({ ok: false, text: e instanceof Error ? e.message : "That didn't save. Check your connection and try again." });
      } finally {
        setBusy(false);
      }
    },
  };
  return <EditContext.Provider value={value}>{children}</EditContext.Provider>;
}

function useEditing() {
  const ctx = useBusinessEdit();
  return ctx?.editing && ctx.canEdit ? ctx : null;
}

// min-w-0 lets a card in the page grid shrink to its column instead of pushing past it.
const editCard = "card min-w-0 space-y-2 ring-2 ring-blue-ink/25";

/** The description, or any one text fact, as a box in its card. */
export function EditableText({ field, label, hint, rows = 4, maxLength, children }: {
  field: "description" | "owner_text"; label: string; hint?: string; rows?: number; maxLength: number; children: React.ReactNode;
}) {
  const ctx = useEditing();
  if (!ctx) return <>{children}</>;
  return (
    <div className={editCard}>
      <label htmlFor={`edit-${field}`} className="label">{label}</label>
      <textarea id={`edit-${field}`} rows={rows} maxLength={maxLength} className="field" value={ctx.draft[field]}
        onChange={(e) => ctx.set(field, e.target.value)} />
      {hint && <p className="meta">{hint}</p>}
    </div>
  );
}

/** Phone, website and booking link, where the contact buttons are. */
export function EditableContact({ children }: { children: React.ReactNode }) {
  const ctx = useEditing();
  if (!ctx) return <>{children}</>;
  const box = (k: "phone" | "website" | "booking_url", label: string, type: string, placeholder: string) => (
    <div>
      <label htmlFor={`edit-${k}`} className="label">{label}</label>
      <input id={`edit-${k}`} type={type} maxLength={k === "phone" ? 40 : 500} placeholder={placeholder} className="field"
        value={ctx.draft[k]} onChange={(e) => ctx.set(k, e.target.value)} />
    </div>
  );
  return (
    <div className={`${editCard} grid gap-3 sm:grid-cols-3`}>
      {box("phone", "Phone", "tel", "519-555-0100")}
      {box("website", "Website", "url", "https://")}
      {box("booking_url", "Booking link", "url", "https://")}
      <p className="meta sm:col-span-3">Empty a box to take it off your page.</p>
    </div>
  );
}

/** The hours card: the note and each day's opening times. */
export function EditableHours({ children }: { children: React.ReactNode }) {
  const ctx = useEditing();
  if (!ctx) return <>{children}</>;
  return (
    <section className={`${editCard} md:col-span-2`}>
      <h2 className="section-title">Hours</h2>
      <div>
        <label htmlFor="edit-hours_note" className="label">Note about your hours</label>
        <input id="edit-hours_note" maxLength={500} className="field" placeholder="e.g. Closed on statutory holidays"
          value={ctx.draft.hours_note} onChange={(e) => ctx.set("hours_note", e.target.value)} />
      </div>
      {ctx.draft.hours ? (
        <>
          <p className="meta">Tick the days you open. If you close after midnight, enter that time, such as 01:00. Holiday and seasonal hours aren&apos;t changed here.</p>
          <HoursEditor week={ctx.draft.hours} onChange={(w) => ctx.set("hours", w)} />
        </>
      ) : (
        <p className="text-sm">Hours aren&apos;t listed yet.{" "}
          <button type="button" className="link" onClick={() => ctx.set("hours", toWeek(null))}>Add opening hours</button></p>
      )}
    </section>
  );
}

/** Access and amenities: the search picker over the premises facts. */
export function EditableAmenities({ children }: { children: React.ReactNode }) {
  const ctx = useEditing();
  if (!ctx) return <>{children}</>;
  return (
    <section className={editCard}>
      <h2 className="section-title">Access and amenities</h2>
      <label htmlFor="edit-amenities" className="label">What&apos;s offered</label>
      <FeaturePicker id="edit-amenities" options={AMENITY_LABELS} value={ctx.draft.amenities}
        onChange={(next) => ctx.set("amenities", keepOnePerFact(ctx.draft.amenities, next))}
        hint={["Search, e.g. step-free, vegan, Wi-Fi", "Add another, e.g. seating or takeout"]} />
      <p className="meta">Choose what&apos;s true. Anything you never choose stays &quot;not known&quot;. Taking one away tells visitors you don&apos;t offer it.</p>
    </section>
  );
}

/** Stays at the bottom of the screen while editing, so Save is always in reach. */
export function EditBar() {
  const ctx = useBusinessEdit();
  if (!ctx?.canEdit) return null;
  if (!ctx.editing) return ctx.msg ? <p role="status" className="rounded-md border border-line bg-bone px-3 py-2 text-sm">{ctx.msg.text}</p> : null;
  return (
    <div className="sticky bottom-3 z-30 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur print:hidden">
      <p className="w-full min-w-0 text-sm sm:w-auto sm:flex-1"><span className="font-medium text-ink">Editing your page.</span> <span className="text-muted">Changes go live when you save.</span></p>
      {ctx.msg && <p role={ctx.msg.ok ? "status" : "alert"} className="w-full text-sm sm:order-last">{ctx.msg.text}</p>}
      <button type="button" className="btn btn-secondary flex-1 sm:flex-none" onClick={ctx.cancel} disabled={ctx.busy}>Cancel</button>
      <button type="button" className="btn btn-primary flex-1 sm:flex-none" onClick={ctx.save} disabled={ctx.busy}>{ctx.busy ? "Saving…" : "Save changes"}</button>
    </div>
  );
}

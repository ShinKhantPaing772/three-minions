"use client";

import { useRef, useState } from "react";

import { FEATURES, type EventForm as Fields, type Organizer } from "@/lib/events";

import { FeaturePicker } from "./FeaturePicker";
import { monthlyChoices, RepeatPicker, weekdayOf } from "./RepeatPicker";

export const BLANK: Fields = { title: "", type: "class", description: "", starts: "", ends: "", attendance_mode: "in_person",
  location_text: "", online_url: "", organizer: { kind: "", id: "" }, is_free: true, tickets: [], age_range: "", rsvp_url: "", capacity: null,
  features: [], registration: false, party_max: 4 };

const MODES: [string, string][] = [["in_person", "In person"], ["online", "Online"], ["mixed", "In person and online"]];
const orNull = (v: string | null) => v?.trim() || null;

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {children}
      {hint && <p className="meta mt-1">{hint}</p>}
    </div>
  );
}

/** One form for adding and editing. The server checks everything again. */
export function EventForm({ initial, types, organizers, repeats, creating, suggesting, submitLabel, onSubmit, features = FEATURES }: {
  initial: Fields; types: string[]; organizers: Organizer[]; repeats?: boolean; submitLabel: string; features?: Record<string, string>;
  /** A new event (or one still waiting for review): only then can it choose to repeat. */
  creating?: boolean;
  /** A suggestion: nothing is pre-chosen as organizer, and it can be someone who isn't listed. */
  suggesting?: boolean;
  onSubmit: (event: Fields) => Promise<void>;
}) {
  const [f, setF] = useState<Fields>(() => {
    const start = { ...initial, features: initial.features ?? [], registration: !!initial.registration, party_max: initial.party_max || 4 };
    return start.organizer.id || suggesting || !organizers.length ? start : { ...start, organizer: organizers[0] };
  });
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setF((now) => ({ ...now, [key]: value }));
  const online = f.attendance_mode !== "in_person";
  const other = f.organizer.kind === "community";
  const repeat = creating ? f.repeat ?? null : null;
  // Registration on Fergie is for in-person events that don't repeat, and only an organizer turns it on.
  const canRegister = !suggesting && !repeats && !repeat && f.attendance_mode !== "online";
  const registering = canRegister && f.registration;

  return (
    <form className="card space-y-5 sm:p-8" onSubmit={async (e) => {
      e.preventDefault();
      setError(null);
      if (f.ends && f.starts && f.ends <= f.starts) { setError("The end must be after the start."); return; }
      if (repeat) {
        const day = weekdayOf(f.starts);
        if (repeat.freq === "weekly" && !repeat.by_day.length) { setError("Choose the days it repeats on."); return; }
        if (repeat.freq === "weekly" && day && !repeat.by_day.includes(day)) { setError("The start date has to be one of the days it repeats on."); return; }
        if (repeat.freq === "monthly" && !monthlyChoices(f.starts).includes(repeat.by_month_week ?? "")) { setError("The start date has to fit the monthly pattern. Choose the pattern again."); return; }
        if (f.ends && f.starts && f.ends.slice(0, 10) !== f.starts.slice(0, 10)) { setError("A repeating event has to end on the day it starts."); return; }
      }
      if (sending.current) return;
      sending.current = true;
      setBusy(true);
      try {
        const { kind, id, name } = f.organizer;
        await onSubmit({ ...f, organizer: kind === "community" ? { kind, id, name: name?.trim() } : { kind, id }, ends: orNull(f.ends),
          location_text: orNull(f.location_text), online_url: orNull(f.online_url), age_range: orNull(f.age_range),
          rsvp_url: registering ? null : orNull(f.rsvp_url), tickets: f.is_free ? [] : f.tickets, registration: registering,
          // Edits never send a pattern: whether an event repeats is set when it's created.
          repeat });
      } catch (err) {
        setError(err instanceof Error ? err.message : "That didn't send. Check your connection and try again.");
      } finally {
        sending.current = false;
        setBusy(false);
      }
    }}>
      <Field id="ev-title" label="Title">
        <input id="ev-title" required minLength={3} maxLength={120} className="field" value={f.title} onChange={(e) => set("title", e.target.value)} />
      </Field>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 [&>*]:min-w-0">
        <Field id="ev-organizer" label="Organized by">
          <select id="ev-organizer" required className="field" value={f.organizer.kind ? `${f.organizer.kind}:${f.organizer.id}` : ""}
            onChange={(e) => { const [kind, id] = e.target.value.split(":"); set("organizer", { kind: kind ?? "", id: id ?? "" }); }}>
            {suggesting && <option value="" disabled>Choose…</option>}
            {suggesting && <option value="community:community">Someone else (type their name)</option>}
            {organizers.map((o) => <option key={`${o.kind}:${o.id}`} value={`${o.kind}:${o.id}`}>{o.name}</option>)}
          </select>
        </Field>
        <Field id="ev-type" label="Type">
          <select id="ev-type" className="field capitalize" value={f.type} onChange={(e) => set("type", e.target.value)}>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
      </div>
      {other && (
        <Field id="ev-organizer-name" label="Who is organizing it?" hint="A group or street name works well. This appears publicly, so only use a person's name if they're happy with that.">
          <input id="ev-organizer-name" required minLength={3} maxLength={80} className="field" value={f.organizer.name ?? ""}
            onChange={(e) => set("organizer", { ...f.organizer, name: e.target.value })} />
        </Field>
      )}
      <Field id="ev-description" label="Description">
        <textarea id="ev-description" rows={5} maxLength={2000} className="field" value={f.description} onChange={(e) => set("description", e.target.value)} />
      </Field>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 [&>*]:min-w-0">
        <Field id="ev-starts" label="Starts" hint="Fergie time.">
          <input id="ev-starts" type="datetime-local" required disabled={repeats} className="field" value={f.starts ?? ""} onChange={(e) => set("starts", e.target.value)} />
        </Field>
        <Field id="ev-ends" label="Ends (optional)">
          <input id="ev-ends" type="datetime-local" disabled={repeats} className="field" value={f.ends ?? ""} onChange={(e) => set("ends", e.target.value)} />
        </Field>
      </div>
      {creating && <RepeatPicker value={repeat} starts={f.starts} onChange={(next) => set("repeat", next)} />}
      {repeats && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm text-yellow-ink">This event repeats, so its dates can&apos;t be changed here yet. Other changes apply to the whole listing.</p>}

      <Field id="ev-mode" label="How to attend">
        <select id="ev-mode" className="field" value={f.attendance_mode} onChange={(e) => set("attendance_mode", e.target.value)}>
          {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Field>
      {f.attendance_mode !== "online" && (
        <Field id="ev-place" label="Place" hint={suggesting ? "This appears publicly. Don't give a private home address unless the people there agree." : undefined}>
          <input id="ev-place" required maxLength={200} className="field" value={f.location_text ?? ""} onChange={(e) => set("location_text", e.target.value)} />
        </Field>
      )}
      {online && (
        <Field id="ev-online" label="Link to join">
          <input id="ev-online" type="url" required maxLength={500} placeholder="https://" className="field" value={f.online_url ?? ""} onChange={(e) => set("online_url", e.target.value)} />
        </Field>
      )}

      <fieldset className="space-y-3">
        <legend className="label">Price</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-ink" checked={f.is_free}
            onChange={(e) => setF((now) => ({ ...now, is_free: e.target.checked, tickets: e.target.checked || now.tickets.length ? now.tickets : [{ name: "General", price: 0 }] }))} />
          This event is free
        </label>
        {!f.is_free && (
          <div className="space-y-2">
            <p className="meta">Prices in Canadian dollars. People pay the organizer, not this site. Leave empty if the price isn&apos;t set.</p>
            {f.tickets.map((t, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input aria-label={`Price ${i + 1} name`} required maxLength={60} placeholder="Adult" className="field flex-1" value={t.name}
                  onChange={(e) => set("tickets", f.tickets.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <input aria-label={`Price ${i + 1} in dollars`} type="number" required min={0} max={10000} step="0.01" className="field !w-28" value={Number.isNaN(t.price) ? "" : t.price}
                  onChange={(e) => set("tickets", f.tickets.map((x, j) => (j === i ? { ...x, price: e.target.valueAsNumber } : x)))} />
                <button type="button" className="link text-sm" onClick={() => set("tickets", f.tickets.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
            {f.tickets.length < 6 && <button type="button" className="link text-sm" onClick={() => set("tickets", [...f.tickets, { name: "", price: 0 }])}>Add a price</button>}
          </div>
        )}
      </fieldset>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 [&>*]:min-w-0">
        <Field id="ev-ages" label="Ages (optional)">
          <input id="ev-ages" maxLength={20} placeholder="12+" className="field" value={f.age_range ?? ""} onChange={(e) => set("age_range", e.target.value)} />
        </Field>
        <Field id="ev-capacity" label={registering ? "Spots (optional)" : "Capacity (optional)"}
          hint={registering ? "How many people can come. Leave it empty for no limit." : undefined}>
          <input id="ev-capacity" type="number" min={1} max={100000} className="field" value={f.capacity ?? ""} onChange={(e) => set("capacity", e.target.value ? Math.floor(Number(e.target.value)) : null)} />
        </Field>
      </div>
      <Field id="ev-features" label="What's offered (optional)"
        hint="Food, access and other things people check before they go. Choose only what's true: the event page says the organizer listed these.">
        <FeaturePicker id="ev-features" options={features} value={f.features} onChange={(next) => set("features", next)} />
      </Field>

      {!suggesting && (
        <fieldset className="space-y-3">
          <legend className="label">Registration</legend>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-ink" checked={registering} disabled={!canRegister}
              onChange={(e) => set("registration", e.target.checked)} />
            <span>
              People register on Fergie to come
              <span className="meta block">
                {repeats || repeat ? "Repeating events can't take registrations yet."
                  : f.attendance_mode === "online" ? "This is for events people come to in person."
                  : "Each registration gets a ticket with a QR code, and you check people in at the door. You see how many registered, never a list of who."}
              </span>
            </span>
          </label>
          {registering && (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 [&>*]:min-w-0">
              <Field id="ev-party" label="People per registration" hint="Someone registering can bring up to this many, themselves included.">
                <input id="ev-party" type="number" required min={1} max={10} className="field" value={Number.isNaN(f.party_max) ? "" : f.party_max}
                  onChange={(e) => set("party_max", e.target.valueAsNumber)} />
              </Field>
            </div>
          )}
        </fieldset>
      )}
      {!registering && (
        <Field id="ev-rsvp" label="RSVP link (optional)" hint="Your own sign-up page. Visitors go straight there.">
          <input id="ev-rsvp" type="url" maxLength={500} placeholder="https://" className="field" value={f.rsvp_url ?? ""} onChange={(e) => set("rsvp_url", e.target.value)} />
        </Field>
      )}

      {error && <p role="alert" className="rounded-md bg-red-wash px-3 py-2 text-sm text-red-ink">{error}</p>}
      <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : submitLabel}</button>
    </form>
  );
}

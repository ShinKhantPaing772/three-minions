"use client";

import { useEffect, useRef, useState } from "react";

import type { Reason } from "@/lib/queue";

const MIN_NOTE = 5;

/**
 * Finishing a choice: a reason from the shared list when someone is turned down or has
 * something removed, and a second yes for what can't easily be taken back.
 */
export function ReasonStep({ id, label, confirm, options, checks, reader, busy, onYes, onBack }: {
  id: string; label: string; confirm?: string; options: Reason[] | null; reader: string; busy: boolean;
  /** For verifying an owner: the ways ownership can have been checked. One must be picked. */
  checks?: Reason[];
  onYes: (reason?: { code: string; note: string }, check?: string) => void; onBack: () => void;
}) {
  const [check, setCheck] = useState("");
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const goBack = useRef<HTMLButtonElement>(null);
  // The safe answer gets the focus, so pressing Enter twice can't confirm by accident.
  useEffect(() => { goBack.current?.focus(); }, []);
  const ready = (!options || (!!code && (code !== "other" || note.trim().length >= MIN_NOTE))) && (!checks || !!check);

  return (
    <div role="alertdialog" aria-labelledby={`${id}-sure`} className="drop space-y-3 rounded-lg border-2 border-ink p-4"
      onKeyDown={(e) => { if (e.key === "Escape") onBack(); }}>
      <p id={`${id}-sure`} className="font-medium text-ink">{label}: {options ? "why?" : checks ? "how did you check?" : "are you sure?"}</p>
      {confirm && <p className="text-sm text-ink">{confirm}</p>}
      {checks && (
        <div>
          <label htmlFor={`${id}-check`} className="label">How did you check they own it?</label>
          <select id={`${id}-check`} className="field" value={check} onChange={(e) => setCheck(e.target.value)} aria-describedby={`${id}-checknote`}>
            <option value="" disabled>Choose how you checked…</option>
            {checks.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
          <p id={`${id}-checknote`} className="mt-1 text-sm text-muted">Only the method is saved, not documents or contact details. Choose what you really did.</p>
        </div>
      )}
      {options && (
        <>
          <div>
            <label htmlFor={`${id}-code`} className="label">Reason</label>
            <select id={`${id}-code`} className="field" value={code} onChange={(e) => setCode(e.target.value)}>
              <option value="" disabled>Choose a reason…</option>
              {options.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-note`} className="label">{code === "other" ? "Say what the reason is" : "Add a note (optional)"}</label>
            <input id={`${id}-note`} className="field" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby={`${id}-reader`} />
          </div>
          <p id={`${id}-reader`} className="text-sm text-muted">{reader} Don&apos;t name who reported anything, or include private details.</p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !ready} onClick={() => onYes(options ? { code, note: note.trim() } : undefined, checks ? check : undefined)}
          className="btn btn-secondary !border-edge">{busy ? "Saving…" : `Yes, ${label.toLowerCase()}`}</button>
        <button ref={goBack} type="button" disabled={busy} className="btn btn-secondary !border-edge" onClick={onBack}>Go back</button>
      </div>
    </div>
  );
}

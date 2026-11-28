"use client";

import { useEffect, useState } from "react";

import { type Consent, getConsent, setConsent } from "@/lib/consent";

const NOW: Record<Consent | "none", string> = {
  accepted: "You chose Accept: your visits are counted with a random ID.",
  declined: "You chose Count me out: your visits count only in anonymous totals.",
  none: "You haven't chosen yet.",
};

/** The banner's counting choice, which anyone can change here at any time, not only on a first visit. */
export function ConsentChoice() {
  // undefined until the browser has been read, so the server render and the first client render match.
  const [choice, setChoice] = useState<Consent | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setChoice(getConsent());
    read();
    window.addEventListener("fergie-consent", read);
    return () => window.removeEventListener("fergie-consent", read);
  }, []);
  return (
    <div className="card space-y-3">
      <p role="status" className="text-sm">{choice === undefined ? " " : NOW[choice ?? "none"]}</p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setConsent("declined")} aria-pressed={choice === "declined"} className="btn btn-secondary">Count me out</button>
        <button onClick={() => setConsent("accepted")} aria-pressed={choice === "accepted"} className="btn btn-secondary">Accept</button>
      </div>
      <p className="text-sm text-muted">Count me out deletes the ID from your browser. Visits already counted keep theirs.</p>
    </div>
  );
}

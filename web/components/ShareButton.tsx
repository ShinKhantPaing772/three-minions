"use client";

import { useState } from "react";

/** Uses the phone's share sheet where there is one, and copies the link elsewhere. */
export function ShareButton({ title }: { title: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setMsg("Link copied."); }
    } catch (e) {
      // Closing the share sheet isn't a failure.
      if (!(e instanceof Error && e.name === "AbortError")) setMsg("Couldn't copy. Copy the address from your browser instead.");
    }
  }
  return (
    <span className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={share} className="chip">Share</button>
      <span role="status" className="meta">{msg}</span>
    </span>
  );
}

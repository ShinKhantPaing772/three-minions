"use client";

import { useEffect, useState } from "react";

import { getConsent, setConsent } from "@/lib/consent";

export function ConsentBanner() {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(getConsent() === null); }, []);
  if (!open) return null;
  const choose = (v: "accepted" | "declined") => { setConsent(v); setOpen(false); };
  return (
    <div role="region" aria-label="Cookie choice" className="fixed inset-x-0 bottom-0 z-50 border-t bg-background p-4 shadow-lg print:hidden">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 text-sm">
        <p className="flex-1 min-w-[16rem]">
          Fergie&apos;s site counts visits to learn what the town needs and to show businesses how people find them.
          Businesses only ever see totals, never you. We ask again in six months.
        </p>
        <button onClick={() => choose("declined")} className="rounded-md border px-4 py-2">Count me out</button>
        <button onClick={() => choose("accepted")} className="rounded-md bg-foreground text-background px-4 py-2">Accept</button>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { getConsent, setConsent } from "@/lib/consent";

export function ConsentBanner() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // Also closes when the choice is made on the privacy page.
    const read = () => setOpen(getConsent() === null);
    read();
    window.addEventListener("fergie-consent", read);
    return () => window.removeEventListener("fergie-consent", read);
  }, []);
  if (!open) return null;
  const choose = (v: "accepted" | "declined") => { setConsent(v); setOpen(false); };
  return (
    <div role="region" aria-label="Cookie choice" className="slide-up fixed inset-x-2 bottom-2 z-50 mx-auto max-w-3xl rounded-xl border border-edge bg-surface p-3 sm:inset-x-3 sm:bottom-3 sm:p-4 shadow-[0_4px_24px_rgb(0_0_0/0.05)] print:hidden">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <p className="min-w-[16rem] flex-1 text-xs leading-snug sm:text-[0.8125rem] sm:leading-relaxed">
          Fergie&apos;s site counts visits to learn what the town needs and to show businesses how people find them.
          Businesses only ever see totals, never you. We ask again in six months.{" "}
          <Link href="/privacy" className="link">Learn more</Link>
        </p>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <button onClick={() => choose("declined")} className="btn btn-secondary">Count me out</button>
          <button onClick={() => choose("accepted")} className="btn btn-secondary">Accept</button>
        </div>
      </div>
    </div>
  );
}

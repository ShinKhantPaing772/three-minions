"use client";

import { useEffect } from "react";

import { track } from "@/lib/consent";

/** Sends one event when the page opens, and contact clicks for links marked data-contact. */
export function Track({ event, businessId, query, results }: { event: "page_view" | "search"; businessId?: string; query?: string; results?: number }) {
  useEffect(() => {
    if (event === "search" && !query) return;
    track(event, { business_id: businessId, query, results_count: results });
    if (!businessId) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-contact]");
      if (a) track("contact_click", { business_id: businessId, action: a.dataset.contact });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [event, businessId, query, results]);
  return null;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Poster, PosterFact, type Look } from "@/components/Poster";
import { serverApiIfFound } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { noticeTitle } from "@/lib/notices";
import type { Notice } from "@/lib/types";

export const metadata: Metadata = { title: "Notice flyer" };

type Full = Notice & { state: "active" | "upcoming" | "resolved" | "expired" };

/** A printable copy of a town notice, for a shop window or someone who isn't online. */
export default async function NoticeFlyer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = await serverApiIfFound<Full>(`/notices/${encodeURIComponent(id)}`);
  if (!n) notFound();

  const over = n.state === "resolved" || n.state === "expired";
  const high = n.severity === "high";
  const look: Look = { icon: "warning", band: over ? "bg-bone text-ink" : high ? "bg-red-wash text-red-ink" : "bg-yellow-wash text-yellow-ink" };
  const warning = n.state === "resolved" ? { text: "Resolved: no longer in effect", tone: "plain" as const }
    : n.state === "expired" ? { text: "Ended: no longer in effect", tone: "plain" as const }
    : n.state === "upcoming" ? { text: "Not in effect yet", tone: "yellow" as const } : null;
  const long = n.text.length > 400;

  return (
    <Poster back={{ href: `/notices/${n.id}`, label: "Back to the notice" }} look={look} headline={high && !over ? "Important notice" : "Town notice"}
      kicker="Fergie town notices" warning={warning} title={noticeTitle(n)} tight={long} path={`/notices/${n.id}`} scan="Scan for the latest on this notice">
      <p className={`mx-auto max-w-lg whitespace-pre-line break-words leading-relaxed text-ink print:max-w-none ${long ? "text-lg print:text-base print:leading-snug" : "text-xl sm:text-2xl print:text-2xl"}`}>{n.text}</p>
      <dl className="mx-auto grid max-w-lg gap-3 text-left print:max-w-none print:grid-cols-2 print:gap-x-6">
        {(n.street || n.neighbourhood) && (
          <PosterFact icon="pin" label="Where"><strong className="capitalize">{[n.street, n.neighbourhood?.replace(/-/g, " ")].filter(Boolean).join(", ")}</strong></PosterFact>
        )}
        <PosterFact icon="calendar" label={n.state === "upcoming" ? "Takes effect" : "From"}><strong>{dateTime(n.starts ?? n.issued)}</strong></PosterFact>
        {n.resolved ? <PosterFact icon="calendar" label="Resolved"><strong>{dateTime(n.resolved)}</strong></PosterFact>
          : n.expires && <PosterFact icon="calendar" label="Expected to end"><strong>{dateTime(n.expires)}</strong></PosterFact>}
        <PosterFact icon="people" label="Source"><strong>{n.source}</strong>{n.edited && <span className="block text-sm">Updated {dateTime(n.edited)}</span>}</PosterFact>
      </dl>
    </Poster>
  );
}

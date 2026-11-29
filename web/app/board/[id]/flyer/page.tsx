import { notFound } from "next/navigation";

import { Icon } from "@/components/Icon";
import { Poster, type Look } from "@/components/Poster";
import { serverApiIfFound } from "@/lib/api";
import { kindName } from "@/lib/board";
import { printDay } from "@/lib/eventRange";

type Post = { id: string; kind: string; title: string; body: string; created: string; neighbourhood?: string | null; from_admin?: boolean };

/** Each kind of post gets its own colour and drawing. The name is always written too, for black-and-white printers. */
const LOOKS: Record<string, Look & { headline?: string }> = {
  lost_found: { icon: "search", band: "bg-yellow-wash text-yellow-ink" },
  road_closure: { icon: "warning", band: "bg-red-wash text-red-ink" },
  looking_for: { icon: "search", band: "bg-blue-wash text-blue-ink" },
  help_offered: { icon: "heart", band: "bg-green-wash text-green-ink" },
  event: { icon: "calendar", band: "bg-blue-wash text-blue-ink" },
  general: { icon: "people", band: "bg-[#f6e7d6] text-[#7a461c]", headline: "Community notice" },
};

/** Long posts get smaller text, so most flyers still fit on one sheet. */
const LONG = 600;
const TEAR_OFF_LIMIT = 450;

/** A printable flyer for the corkboard at the general store (Corkboard bounty). */
export default async function Flyer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await serverApiIfFound<Post>(`/board/${id}`);
  if (!p) notFound();
  const look = LOOKS[p.kind] ?? LOOKS.general;
  const dense = p.body.length > LONG;
  const size = p.body.length <= 220 ? "text-xl sm:text-2xl print:text-2xl" : p.body.length <= LONG ? "text-lg print:text-lg" : "text-base print:text-sm";
  const when = printDay(p.created.slice(0, 10), { month: "long", day: "numeric", year: "numeric" });

  // Strips to tear off suit things people want to follow up. A road closure isn't one.
  return (
    <Poster back={{ href: `/board/${id}`, label: "Back to the post" }} look={look} headline={look.headline ?? kindName(p.kind)}
      kicker="Fergie community board" title={p.title} tight={dense} path={`/board/${id}`} scan="Scan for updates and replies"
      tearOff={p.kind !== "road_closure" && p.body.length <= TEAR_OFF_LIMIT ? {} : null}>
      <p className={`mx-auto max-w-lg whitespace-pre-line break-words leading-relaxed text-ink ${dense ? "print:max-w-none print:leading-snug" : ""} ${size}`}>{p.body}</p>
      {p.kind === "road_closure" && !p.from_admin && <p className="text-base font-semibold text-ink">Not an official alert. See town notices.</p>}
      <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-body">
        {p.neighbourhood && <span className="inline-flex items-center gap-1.5 capitalize"><Icon name="pin" size={15} />{p.neighbourhood.replace(/-/g, " ")}</span>}
        <span className="inline-flex items-center gap-1.5"><Icon name="calendar" size={15} />Posted {when}</span>
      </p>
    </Poster>
  );
}

import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { Icon } from "@/components/Icon";
import { PrintButton } from "@/components/PrintButton";
import { serverApiIfFound } from "@/lib/api";
import { townToday, printDay } from "@/lib/eventRange";
import { kindName } from "@/lib/board";
import { qrSvg, SITE_URL } from "@/lib/qr";

type Post = { id: string; kind: string; title: string; body: string; created: string; neighbourhood?: string | null };

/** Each kind of post gets its own colour and drawing. The name is always written too, for black-and-white printers. */
const LOOKS: Record<string, { icon: React.ComponentProps<typeof Icon>["name"]; band: string; headline?: string }> = {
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
const TEAR_OFFS = 7;

/** A printable flyer for the corkboard at the general store (Corkboard bounty). */
export default async function Flyer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await serverApiIfFound<Post>(`/board/${id}`);
  if (!p) notFound();
  const qr = await qrSvg(`/board/${id}`);
  const look = LOOKS[p.kind] ?? LOOKS.general;
  const site = SITE_URL.replace(/^https?:\/\//, "");
  const address = `${site}/board/${id}`;
  // A long post is set tighter on paper, so it has a better chance of fitting on one sheet.
  const dense = p.body.length > LONG;
  const size = p.body.length <= 220 ? "text-xl sm:text-2xl print:text-2xl" : p.body.length <= LONG ? "text-lg print:text-lg" : "text-base print:text-sm";
  // Strips to tear off suit things people want to follow up. A road closure isn't one.
  const tearOffs = p.kind !== "road_closure" && p.body.length <= TEAR_OFF_LIMIT;
  const when = printDay(p.created.slice(0, 10), { month: "long", day: "numeric", year: "numeric" });

  return (
    <div className="flyer-page mx-auto max-w-2xl space-y-5 print:max-w-none print:space-y-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <BackLink href={`/board/${id}`}>Back to the post</BackLink>
        <PrintButton />
      </div>

      {/* On screen the sheet is pinned to a corkboard. On paper only the sheet prints. */}
      <div className="corkboard rounded-2xl p-3 pt-6 sm:p-8 print:p-0">
        <article className="flyer relative border-2 border-ink bg-surface p-2 text-center shadow-[0_10px_30px_rgb(0_0_0/0.14)] print:shadow-none">
          <span aria-hidden="true" className="pushpin print:hidden" />
          <div className="border border-ink/30">
            <div className={`flex flex-col items-center gap-2 border-b-2 border-ink px-4 py-5 ${dense ? "print:gap-1 print:py-2" : "print:py-3"} ${look.band}`}>
              <span aria-hidden="true" className={`flex size-12 items-center justify-center rounded-full border-2 border-current bg-surface print:size-10 ${dense ? "print:hidden" : ""}`}>
                <Icon name={look.icon} size={22} />
              </span>
              <p className="text-2xl font-bold uppercase tracking-[0.18em] sm:text-3xl">{look.headline ?? kindName(p.kind)}</p>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-ink">Fergie community board</p>
            </div>

            <div className={`space-y-5 px-5 py-8 sm:px-10 ${dense ? "print:space-y-2 print:py-3" : "print:space-y-4 print:py-5"}`}>
              <h1 className={`text-balance break-words font-serif leading-[1.08] tracking-tight text-ink ${dense ? "text-3xl sm:text-4xl print:text-3xl" : p.title.length > 40 ? "text-3xl sm:text-4xl" : "text-4xl sm:text-6xl print:text-6xl"}`}>{p.title}</h1>
              <div aria-hidden="true" className={`flex items-center justify-center gap-3 ${dense ? "print:hidden" : ""}`}>
                <span className="h-px w-16 bg-ink/40" /><span className="size-2 rotate-45 bg-ink" /><span className="h-px w-16 bg-ink/40" />
              </div>
              <p className={`mx-auto max-w-lg whitespace-pre-line break-words leading-relaxed text-ink ${dense ? "print:max-w-none print:leading-snug" : ""} ${size}`}>{p.body}</p>
              <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-body">
                {p.neighbourhood && <span className="inline-flex items-center gap-1.5 capitalize"><Icon name="pin" size={15} />{p.neighbourhood.replace(/-/g, " ")}</span>}
                <span className="inline-flex items-center gap-1.5"><Icon name="calendar" size={15} />Posted {when}</span>
              </p>
            </div>

            <div className="flex break-inside-avoid flex-col items-center gap-4 border-t-2 border-dashed border-ink/40 px-5 py-6 sm:flex-row sm:text-left print:flex-row print:gap-6 print:py-3 print:text-left">
              <figure className="shrink-0 border-2 border-ink bg-white p-2">
                <div className="size-36 [&>svg]:size-full print:size-32" role="img" aria-label="QR code that opens this post" dangerouslySetInnerHTML={{ __html: qr }} />
                <figcaption className="bg-ink px-2 py-1 text-center text-xs font-bold uppercase tracking-[0.2em] text-white">Scan me</figcaption>
              </figure>
              <div className="min-w-0 space-y-2">
                <p className="font-serif text-2xl leading-snug text-ink">Scan for updates and replies</p>
                <p className="text-sm text-body">No camera? Type this address:</p>
                <p className="break-all font-mono text-sm font-semibold text-ink">{address}</p>
              </div>
            </div>

            <p className="border-t border-ink/20 px-4 py-2 text-xs text-body">
              Printed {printDay(townToday(), { month: "long", day: "numeric" })}. Things change, so check online for the latest.
            </p>
          </div>

          {tearOffs && (
            <div className="tear-offs mt-2 break-inside-avoid border-t-2 border-dashed border-ink/60">
              <p className="py-1 text-xs uppercase tracking-[0.2em] text-body">Cut along the lines and take one</p>
              {/* The strips repeat the same words, so screen readers hear them once. */}
              <p className="sr-only">{p.title}. {address}</p>
              <ul aria-hidden="true" className="grid grid-cols-5 border-t border-dashed border-ink/40 sm:grid-cols-7 print:grid-cols-7">
                {Array.from({ length: TEAR_OFFS }, (_, n) => (
                  <li key={n} className={`flex h-48 items-center justify-center overflow-hidden border-r border-dashed border-ink/40 last:border-r-0 print:h-44 ${n >= 5 ? "hidden sm:flex print:flex" : ""}`}>
                    <span className="tear-text flex flex-col items-center gap-0.5 px-1 whitespace-nowrap text-ink">
                      <strong className="max-h-40 overflow-hidden text-xs">{p.title.length > 24 ? `${p.title.slice(0, 23).trimEnd()}…` : p.title}</strong>
                      <span className="font-mono text-[0.625rem]">{site}</span>
                      <span className="font-mono text-[0.625rem] font-semibold">/board/{id}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}

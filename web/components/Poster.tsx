import { BackLink } from "@/components/BackLink";
import { Icon } from "@/components/Icon";
import { PrintButton } from "@/components/PrintButton";
import { printDay, townToday } from "@/lib/eventRange";
import { qrSvg, SITE_URL } from "@/lib/qr";

export type Look = { icon: React.ComponentProps<typeof Icon>["name"]; band: string };

const TEAR_OFFS = 7;
const WARNINGS = { red: "bg-red-wash text-red-ink border-red-ink", yellow: "bg-yellow-wash text-yellow-ink border-yellow-ink", plain: "bg-bone text-ink border-ink" };

/** One line of the details on a poster, such as when or where. */
export function PosterFact({ icon, label, children }: { icon: Look["icon"]; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border border-ink/40 print:size-7"><Icon name={icon} size={17} /></span>
      <div className="min-w-0">
        <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-body">{label}</dt>
        <dd className="break-words text-lg leading-snug text-ink print:text-base">{children}</dd>
      </div>
    </div>
  );
}

/**
 * The printable sheet every flyer and window sign shares: pinned to a corkboard on screen,
 * and on paper a coloured banner, the news, a framed QR code with the address written out,
 * and sometimes strips to tear off. Banners always say in words what their colour means.
 */
export async function Poster({ back, look, headline, kicker, warning, title, tight, children, path, scan, footnote, tearOff }: {
  back: { href: string; label: string };
  look: Look;
  headline: string;
  kicker: string;
  /** Something nobody should miss, such as an event being cancelled. */
  warning?: { text: string; tone: keyof typeof WARNINGS } | null;
  title: string;
  /** Closer spacing on paper, for a sheet with a lot on it. */
  tight?: boolean;
  children: React.ReactNode;
  /** The page the QR code opens, such as "/events/evt_001". */
  path: string;
  scan: string;
  footnote?: string;
  /** Strips to tear off. `note` is one extra short line, such as the date. */
  tearOff?: { note?: string } | null;
}) {
  const qr = await qrSvg(path);
  const site = SITE_URL.replace(/^https?:\/\//, "");
  const address = `${site}${path}`;
  const long = title.length > 40;

  return (
    <div className="flyer-page mx-auto max-w-2xl space-y-5 print:max-w-none print:space-y-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <BackLink href={back.href}>{back.label}</BackLink>
        <PrintButton />
      </div>

      {/* On screen the sheet is pinned to a corkboard. On paper only the sheet prints. */}
      <div className="corkboard rounded-2xl p-3 pt-6 sm:p-8 print:p-0">
        <article className="flyer relative border-2 border-ink bg-surface p-2 text-center shadow-[0_10px_30px_rgb(0_0_0/0.14)] print:shadow-none">
          <span aria-hidden="true" className="pushpin print:hidden" />
          <div className="border border-ink/30">
            <div className={`flex flex-col items-center gap-2 border-b-2 border-ink px-4 py-5 ${tight ? "print:gap-1 print:py-2" : "print:py-3"} ${look.band}`}>
              <span aria-hidden="true" className={`flex size-12 items-center justify-center rounded-full border-2 border-current bg-surface print:size-10 ${tight ? "print:hidden" : ""}`}>
                <Icon name={look.icon} size={22} />
              </span>
              <p className="break-words text-2xl font-bold uppercase tracking-[0.18em] sm:text-3xl">{headline}</p>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-ink">{kicker}</p>
            </div>

            <div className={`space-y-5 px-5 py-8 sm:px-10 ${tight ? "print:space-y-2 print:py-3" : "print:space-y-4 print:py-5"}`}>
              {warning && <p className={`border-2 px-3 py-2 text-xl font-bold uppercase tracking-wide ${WARNINGS[warning.tone]}`}>{warning.text}</p>}
              <h1 className={`text-balance break-words font-serif leading-[1.08] tracking-tight text-ink ${long ? "text-3xl sm:text-4xl print:text-3xl" : tight ? "text-4xl sm:text-5xl print:text-4xl" : "text-4xl sm:text-6xl print:text-6xl"}`}>{title}</h1>
              <div aria-hidden="true" className={`flex items-center justify-center gap-3 ${tight ? "print:hidden" : ""}`}>
                <span className="h-px w-16 bg-ink/40" /><span className="size-2 rotate-45 bg-ink" /><span className="h-px w-16 bg-ink/40" />
              </div>
              {children}
            </div>

            <div className={`flex break-inside-avoid flex-col items-center gap-4 border-t-2 border-dashed border-ink/40 px-5 py-6 sm:flex-row sm:text-left print:flex-row print:gap-6 print:text-left ${tight ? "print:py-2" : "print:py-3"}`}>
              <figure className="shrink-0 border-2 border-ink bg-white p-2">
                <div className={`size-36 [&>svg]:size-full ${tight ? "print:size-28" : "print:size-32"}`} role="img" aria-label="QR code that opens this page online" dangerouslySetInnerHTML={{ __html: qr }} />
                <figcaption className="bg-ink px-2 py-1 text-center text-xs font-bold uppercase tracking-[0.2em] text-white">Scan me</figcaption>
              </figure>
              <div className="min-w-0 space-y-2">
                <p className="font-serif text-2xl leading-snug text-ink">{scan}</p>
                <p className="text-sm text-body">No camera? Type this address:</p>
                <p className="break-all font-mono text-sm font-semibold text-ink">{address}</p>
              </div>
            </div>

            <p className="border-t border-ink/20 px-4 py-2 text-xs text-body">
              {footnote ? `${footnote} ` : ""}Printed {printDay(townToday(), { month: "long", day: "numeric" })}. Things change, so check online for the latest.
            </p>
          </div>

          {tearOff && (
            <div className="tear-offs mt-2 break-inside-avoid border-t-2 border-dashed border-ink/60">
              <p className="py-1 text-xs uppercase tracking-[0.2em] text-body">Cut along the lines and take one</p>
              {/* The strips repeat the same words, so screen readers hear them once. */}
              <p className="sr-only">{title}. {tearOff.note} {address}</p>
              <ul aria-hidden="true" className="grid grid-cols-5 border-t border-dashed border-ink/40 sm:grid-cols-7 print:grid-cols-7">
                {Array.from({ length: TEAR_OFFS }, (_, n) => (
                  <li key={n} className={`flex h-48 items-center justify-center overflow-hidden border-r border-dashed border-ink/40 last:border-r-0 print:h-44 ${n >= 5 ? "hidden sm:flex print:flex" : ""}`}>
                    {/* The whole address is on every strip, over two lines, so it's never cut short. */}
                    <span className="tear-text flex flex-col items-center gap-0.5 px-1 whitespace-nowrap text-ink">
                      <strong className="max-h-40 overflow-hidden text-xs">{title.length > 24 ? `${title.slice(0, 23).trimEnd()}…` : title}</strong>
                      {tearOff.note && <span className="text-[0.625rem]">{tearOff.note}</span>}
                      <span className="font-mono text-[0.625rem]">{site}</span>
                      <span className="font-mono text-[0.625rem] font-semibold">{path}</span>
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

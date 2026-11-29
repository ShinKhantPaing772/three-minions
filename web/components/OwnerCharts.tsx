import { Icon } from "@/components/Icon";

export const OTHER = "Other (small groups)";

const NAMES: Record<string, string> = { call: "Calls", directions: "Directions", website: "Website visits", booking: "Bookings",
  search_engine: "Search engines", direct: "Typed the address", social: "Social media", ai_assistant: "AI assistants",
  qr: "QR code in a window", fergie: "Fergie", nearby: "Nearby towns", elsewhere: "Further away", unknown: "Unknown", other: "Other" };

type IconName = React.ComponentProps<typeof Icon>["name"];
/** A drawing beside the rows where one helps. The row's name is always written. */
const ROW_ICONS: Record<string, IconName> = { call: "phone", directions: "pin", website: "globe", booking: "calendar",
  search_engine: "search", direct: "arrow", social: "people", ai_assistant: "plus", qr: "ticket" };

/** Rows that aren't one real group are grey, so they don't compete with the ones that are. */
const GREY = new Set([OTHER, "other", "unknown"]);

/** One of a card's rows per group: its name, a bar and the figure. `whole` adds each row's share of that total. */
export function Breakdown({ title, tone, icon, data, whole, of }: {
  title: string; tone: string; icon: IconName; data: Record<string, number>; whole?: number | null; of?: string;
}) {
  const rows = Object.entries(data);
  const max = Math.max(1, ...rows.map(([, v]) => v));
  return (
    <section className={`${tone} card kind-card space-y-4`}>
      <h2 className="section-title flex items-center gap-3">
        <span aria-hidden="true" className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-[var(--kind-wash)] text-[var(--kind-ink)] min-[400px]:flex"><Icon name={icon} size={20} /></span>
        {title}
      </h2>
      {rows.length === 0 ? <p className="text-sm text-muted">Not enough visits yet to show this without identifying anyone.</p> : (
        <>
          <ul className="space-y-3 text-sm">
            {rows.map(([k, v]) => (
              <li key={k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_5.5rem]">
                <span className="flex items-center gap-1.5 break-words">
                  {ROW_ICONS[k] && <span aria-hidden="true" className="flex text-[var(--kind-ink)]"><Icon name={ROW_ICONS[k]} size={14} /></span>}
                  {NAMES[k] ?? k}
                </span>
                <span className="order-last col-span-2 h-2.5 overflow-hidden rounded-full bg-bone sm:order-none sm:col-span-1">
                  <span className={`grow-x block h-full rounded-full ${GREY.has(k) ? "bg-edge" : "bg-[var(--kind-ink)]"}`} style={{ width: `${(v / max) * 100}%` }} />
                </span>
                <span className="text-right tabular-nums">
                  <span className="font-semibold text-ink">{v}+</span>
                  {!!whole && <span className="text-muted"> · {Math.min(100, Math.round((v / whole) * 100))}%</span>}
                </span>
              </li>
            ))}
          </ul>
          {!!whole && of && <p className="meta">Each percentage is about that row&apos;s share of {of}, worked out from the rounded figures.</p>}
        </>
      )}
    </section>
  );
}

/** One of the headline figures, with its own colour and drawing. */
export function Stat({ label, tone, icon, note, children }: { label: string; tone: string; icon: IconName; note?: string; children: React.ReactNode }) {
  return (
    <div className={`${tone} card flex items-start gap-4 !border-t-4 !border-t-[var(--kind-ink)]`}>
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--kind-wash)] text-[var(--kind-ink)]"><Icon name={icon} size={22} /></span>
      <div className="min-w-0">
        <dt className="eyebrow">{label}</dt>
        <dd className="font-serif text-4xl text-ink">{children}</dd>
        {note && <dd className="mt-1 text-xs text-muted">{note}</dd>}
      </div>
    </div>
  );
}

/** The most common named searches, as a sentence. All of them if several are level. */
export function topSearches(searches: Record<string, number>): string | null {
  const named = Object.entries(searches).filter(([k]) => k !== OTHER);
  if (!named.length) return null;
  const best = Math.max(...named.map(([, v]) => v));
  const top = named.filter(([, v]) => v === best).map(([k]) => `“${k}”`);
  return top.length === 1
    ? `${top[0]} was the most common named search before people opened your page.`
    : `${top.slice(0, -1).join(", ")} and ${top[top.length - 1]} were level as the most common named searches before people opened your page.`;
}

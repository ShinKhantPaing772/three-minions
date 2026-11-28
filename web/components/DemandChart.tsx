import { printDay } from "@/lib/eventRange";
import type { Gaps } from "@/lib/types";

const short = (iso: string) => printDay(iso, { month: "short", day: "numeric" });

/**
 * People searching, one column for each stretch of time. A count under the privacy limit is never sent,
 * so its column is striped and only reaches the limit's line: it could be anything below it.
 */
export function DemandChart({ counts, periods, min, max, large }: {
  counts: (number | null)[]; periods: Gaps["periods"]; min: number; max: number; large?: boolean;
}) {
  // One scale for every need, so charts can be compared with each other.
  const top = Math.max(min * 2, max);
  const height = (n: number) => `${(n / top) * 100}%`;
  return (
    <figure className="w-full text-ink">
      <ol className="grid grid-cols-3 gap-x-2">
        {counts.map((n, i) => (
          <li key={periods[i].from} className="flex min-w-0 flex-col">
            <div className={`relative ${large ? "h-56" : "h-28"} pt-6`}>
              <div className="relative h-full border-b border-ink/30">
                {/* The privacy limit. Each column draws its own piece of the line. */}
                <span aria-hidden="true" className="absolute -inset-x-1 border-t border-dashed border-muted" style={{ bottom: height(min) }} />
                <div aria-hidden="true" className={`grow-y absolute inset-x-[12%] bottom-0 rounded-t-sm ${n === null ? "hatched" : "bg-blue-ink"}`} style={{ height: height(n ?? min) }} />
                <p className={`absolute inset-x-0 pb-1 text-center font-medium tabular-nums ${large ? "text-lg" : "text-sm"}`} style={{ bottom: height(n ?? min) }}>
                  {n === null ? <span className="whitespace-nowrap text-xs text-muted">Under {min}</span> : <>{n}+<span className="sr-only"> people</span></>}
                </p>
              </div>
            </div>
            {/* Each date stays whole: on narrow columns the second one goes on its own line. */}
            <p className={`pt-1 text-center text-muted ${large ? "text-sm" : "text-xs leading-tight"}`}>
              <span className="inline-block whitespace-nowrap">{short(periods[i].from)} to</span>{" "}
              <span className="inline-block whitespace-nowrap">{short(periods[i].to)}</span>
            </p>
          </li>
        ))}
      </ol>
      <figcaption className={`pt-2 text-muted ${large ? "text-sm" : "text-xs"}`}>
        People searching{large ? `. Numbers are rounded down. The dashed line is ${min} people: below it, a column is striped and we don't say how many.` : ""}
      </figcaption>
    </figure>
  );
}

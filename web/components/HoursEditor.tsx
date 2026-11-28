"use client";

export type Week = Record<string, string[][]>;
export const WEEK_DAYS: [string, string][] = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"],
  ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
const MAX_TIMES = 4;

/** All seven days, so a day that's missing reads as closed in the form. */
export const toWeek = (hours: Week | null | undefined): Week => Object.fromEntries(WEEK_DAYS.map(([d]) => [d, hours?.[d] ?? []]));
export const sameWeek = (a: Week, b: Week) => JSON.stringify(toWeek(a)) === JSON.stringify(toWeek(b));

export function HoursEditor({ week, onChange }: { week: Week; onChange: (w: Week) => void }) {
  const setDay = (day: string, times: string[][]) => onChange({ ...week, [day]: times });
  return (
    // Laid out by the width of its own box, not the window: in a narrow card the times stack.
    <div className="@container min-w-0 divide-y divide-line rounded-md border border-line">
      {WEEK_DAYS.map(([day, name]) => {
        const times = week[day] ?? [];
        return (
          <div key={day} role="group" aria-label={name} className="grid min-w-0 gap-2 p-3 @lg:grid-cols-[9rem_minmax(0,1fr)]">
            <label className="flex min-h-[2.625rem] items-center gap-2 text-sm font-medium text-ink">
              <input type="checkbox" className="size-4 accent-ink" checked={times.length > 0}
                onChange={(e) => setDay(day, e.target.checked ? [["09:00", "17:00"]] : [])} />
              {name}
            </label>
            {!times.length ? <p className="flex items-center text-sm text-muted">Closed</p> : (
              <div className="min-w-0 space-y-2">
                {times.map((range, i) => (
                  <div key={i} className="space-y-2 @lg:flex @lg:flex-wrap @lg:items-center @lg:gap-2 @lg:space-y-0">
                    {[0, 1].map((end) => (
                      <span key={end} className="flex min-w-0 items-center gap-2">
                        {/* A narrow box stacks the two times, so each says which it is. */}
                        <span aria-hidden="true" className="w-14 shrink-0 text-sm text-muted @lg:hidden">{end ? "Closes" : "Opens"}</span>
                        {end === 1 && <span aria-hidden="true" className="hidden text-sm text-muted @lg:inline">to</span>}
                        <input type="time" required className="field min-w-0 flex-1 @lg:!w-auto @lg:flex-none" value={range[end]}
                          aria-label={`${name} ${end ? "closes" : "opens"}${times.length > 1 ? `, time ${i + 1}` : ""}`}
                          onChange={(e) => setDay(day, times.map((r, j) => (j === i ? (end ? [r[0], e.target.value] : [e.target.value, r[1]]) : r)))} />
                      </span>
                    ))}
                    {times.length > 1 && <button type="button" className="link text-sm" onClick={() => setDay(day, times.filter((_, j) => j !== i))}>Remove</button>}
                  </div>
                ))}
                {times.length < MAX_TIMES && (
                  <button type="button" className="link text-sm" onClick={() => setDay(day, [...times, ["", ""]])}>Add another time on {name}</button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

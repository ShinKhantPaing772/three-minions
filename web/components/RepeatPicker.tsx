"use client";

import type { Repeat } from "@/lib/events";

const DAYS: [string, string, string][] = [["Mo", "Mon", "Monday"], ["Tu", "Tue", "Tuesday"], ["We", "Wed", "Wednesday"], ["Th", "Thu", "Thursday"],
  ["Fr", "Fri", "Friday"], ["Sa", "Sat", "Saturday"], ["Su", "Sun", "Sunday"]];
const NTH: Record<string, string> = { "1": "first", "2": "second", "3": "third", "4": "fourth", last: "last" };

/** The weekday code ("Tu") of a form date like 2026-12-08T09:00, or null without one. */
export function weekdayOf(starts: string | null): string | null {
  if (!starts || starts.length < 10) return null;
  const d = new Date(`${starts.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : DAYS[(d.getUTCDay() + 6) % 7][0];
}

/** The monthly patterns a start date fits: its week of the month (first to fourth) and "last" when it's the month's last one. */
export function monthlyChoices(starts: string | null): string[] {
  const day = weekdayOf(starts);
  if (!day || !starts) return [];
  const date = Number(starts.slice(8, 10));
  const d = new Date(`${starts.slice(0, 10)}T12:00:00Z`);
  const lastOfMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const n = Math.floor((date - 1) / 7) + 1;
  return [...(n <= 4 ? [`${n}-${day}`] : []), ...(date + 7 > lastOfMonth ? [`last-${day}`] : [])];
}

const dayName = (code: string) => DAYS.find(([c]) => c === code)?.[2] ?? code;
const monthlyLabel = (v: string) => { const [n, d] = v.split("-"); return `The ${NTH[n]} ${dayName(d)} of each month`; };

/** Whether and how a new event repeats. Only shown when an event is created. */
export function RepeatPicker({ value, starts, onChange }: { value: Repeat | null; starts: string | null; onChange: (next: Repeat | null) => void }) {
  const day = weekdayOf(starts);
  const monthly = monthlyChoices(starts);
  const choose = (freq: string) => {
    if (freq === "weekly") onChange({ freq, by_day: day ? [day] : [], by_month_week: null, until: value?.until ?? null });
    else if (freq === "monthly") onChange({ freq, by_day: [], by_month_week: monthly[0] ?? null, until: value?.until ?? null });
    else onChange(null);
  };
  const toggle = (code: string) => value && onChange({ ...value, by_day: value.by_day.includes(code) ? value.by_day.filter((d) => d !== code) : [...value.by_day, code] });

  return (
    <fieldset className="space-y-3">
      <legend className="label">Repeats</legend>
      <select id="ev-repeat" aria-label="Repeats" className="field" value={value?.freq ?? "none"} onChange={(e) => choose(e.target.value)}>
        <option value="none">Doesn&apos;t repeat</option>
        <option value="weekly">Every week</option>
        <option value="monthly">Every month</option>
      </select>
      {value?.freq === "weekly" && (
        <div role="group" aria-label="Days it repeats on" className="flex flex-wrap gap-2">
          {DAYS.map(([code, short, long]) => (
            <label key={code} className={`chip cursor-pointer ${value.by_day.includes(code) ? "chip-on" : ""}`}>
              <input type="checkbox" className="sr-only" checked={value.by_day.includes(code)} onChange={() => toggle(code)} />
              <span aria-hidden="true">{short}</span><span className="sr-only">{long}</span>
            </label>
          ))}
        </div>
      )}
      {value?.freq === "monthly" && (monthly.length ? (
        <select aria-label="Which day of the month" className="field" value={value.by_month_week ?? ""} onChange={(e) => onChange({ ...value, by_month_week: e.target.value })}>
          {/* A start date that moves keeps a choice it no longer fits; sending it says what to fix. */}
          {value.by_month_week && !monthly.includes(value.by_month_week) && <option value={value.by_month_week}>{monthlyLabel(value.by_month_week)}</option>}
          {monthly.map((v) => <option key={v} value={v}>{monthlyLabel(v)}</option>)}
        </select>
      ) : <p className="meta">Choose the start date first. The pattern follows it.</p>)}
      {value && (
        <div>
          <label htmlFor="ev-until" className="label">Last date (optional)</label>
          <input id="ev-until" type="date" className="field !w-auto" min={starts?.slice(0, 10) || undefined} value={value.until ?? ""}
            onChange={(e) => onChange({ ...value, until: e.target.value || null })} />
          <p className="meta mt-1">The first date is the start above. Each date has the same times. This can&apos;t be changed once the event is listed, and repeating events can&apos;t take registrations on Fergie.</p>
        </div>
      )}
    </fieldset>
  );
}

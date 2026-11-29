import Link from "next/link";

import { Icon } from "@/components/Icon";
import { SEARCH_MAX } from "@/lib/search";

/**
 * The search box above a list. A plain form, so it works without JavaScript and the address of a search
 * can be shared. `keep` holds the choices already made, such as a filter, so searching doesn't drop them.
 */
export function ListSearch({ action, label, placeholder, q, keep = {}, clearHref }: {
  action: string; label: string; placeholder: string; q: string; keep?: Record<string, string | undefined>; clearHref: string;
}) {
  return (
    // The key puts the box back in step with the address after "Clear search" or going back.
    <form key={q} role="search" action={action} className="max-w-2xl space-y-1.5">
      {Object.entries(keep).map(([name, value]) => value ? <input key={name} type="hidden" name={name} value={value} /> : null)}
      <label htmlFor="q" className="label">{label}</label>
      <div className="flex gap-2">
        <input id="q" name="q" type="search" defaultValue={q} maxLength={SEARCH_MAX} placeholder={placeholder} className="field min-w-0 flex-1" />
        <button className="btn btn-primary"><Icon name="search" />Search</button>
      </div>
      {q && (
        <p className="text-sm">
          Showing matches for &ldquo;<span className="break-words font-medium text-ink">{q}</span>&rdquo;.{" "}
          <Link href={clearHref} scroll={false} className="link">Clear search</Link>
        </p>
      )}
    </form>
  );
}

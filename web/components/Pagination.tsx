import Link from "next/link";

import { pageNumbers } from "@/lib/paging";

/**
 * Page controls. Give `href` for pages with their own address (they work without JavaScript),
 * or `onPage` for a list that changes in place.
 */
export function Pagination({ page, last, label, href, onPage, compact }: {
  page: number; last: number; label: string; href?: (n: number) => string; onPage?: (n: number) => void; compact?: boolean;
}) {
  if (last <= 1) return null;
  const item = (n: number, text: React.ReactNode, name: string, off?: boolean) => {
    const here = n === page && typeof text === "number";
    const look = `chip justify-center ${compact ? "!min-w-9 !px-2" : "!min-w-11"} ${here ? "chip-on" : ""}`;
    if (off) return <span aria-hidden="true" className={`${look} opacity-40`}>{text}</span>;
    return href
      ? <Link href={href(n)} aria-label={name} aria-current={here ? "page" : undefined} className={look}>{text}</Link>
      : <button type="button" onClick={() => onPage?.(n)} aria-label={name} aria-current={here ? "page" : undefined} className={look}>{text}</button>;
  };
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-center gap-1.5">
      <span>{item(page - 1, compact ? "‹" : "Previous", "Previous page", page === 1)}</span>
      {compact ? <span className="px-2 text-sm tabular-nums text-muted">Page {page} of {last}</span>
        : pageNumbers(page, last).map((n, i) => (
          <span key={n || `gap-${i}`}>{n ? item(n, n, `Page ${n}`) : <span aria-hidden="true" className="px-1 text-muted">…</span>}</span>
        ))}
      <span>{item(page + 1, compact ? "›" : "Next", "Next page", page === last)}</span>
    </nav>
  );
}

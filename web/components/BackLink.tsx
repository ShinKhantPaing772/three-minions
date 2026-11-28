import Link from "next/link";

import { Icon } from "./Icon";

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="-my-3 inline-flex items-center gap-1.5 py-3 text-sm text-muted hover:text-ink">
      <span className="rotate-180"><Icon name="arrow" size={14} /></span>{children}
    </Link>
  );
}

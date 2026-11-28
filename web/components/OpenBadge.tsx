import type { Business } from "@/lib/types";

export function OpenBadge({ b }: { b: Business }) {
  if (b.status === "closed") return <span className="tag tag-red">Permanently closed</span>;
  if (b.open_now === null) return <span className="tag tag-plain">Hours not listed</span>;
  return <span className={`tag ${b.open_now ? "tag-green" : "tag-plain"}`}>{b.open_now ? "Open now" : "Closed now"}</span>;
}

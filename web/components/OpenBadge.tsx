import type { Business } from "@/lib/types";

export function OpenBadge({ b }: { b: Business }) {
  if (b.status === "closed") return <span className="mt-2 inline-block text-xs text-red-700 dark:text-red-400">Permanently closed</span>;
  if (b.open_now === null) return <span className="mt-2 inline-block text-xs opacity-60">Hours not listed</span>;
  return (
    <span className={`mt-2 inline-block text-xs font-medium ${b.open_now ? "text-green-700 dark:text-green-400" : "opacity-70"}`}>
      {b.open_now ? "Open now" : "Closed now"}
    </span>
  );
}

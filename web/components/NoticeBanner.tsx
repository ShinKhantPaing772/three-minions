import Link from "next/link";

import { serverApi } from "@/lib/api";

/** Shows the town's active notices on every page, so urgent news reaches people who never go looking. */
export async function NoticeBanner() {
  let active: { id: string; text: string }[] = [];
  try { active = (await serverApi<{ active: { id: string; text: string }[] }>("/notices")).active; } catch { return null; }
  if (!active.length) return null;
  return (
    <div className="bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100 text-sm px-4 py-2 text-center">
      {active[0].text} <Link href="/notices" className="underline">{active.length > 1 ? `All ${active.length} notices` : "Details"}</Link>
    </div>
  );
}

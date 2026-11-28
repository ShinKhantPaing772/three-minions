import Link from "next/link";

import { serverApi } from "@/lib/api";

/** Shows the town's active notices on every page, so urgent news reaches people who never go looking. */
export async function NoticeBanner() {
  let active: { id: string; text: string }[] = [];
  try { active = (await serverApi<{ active: { id: string; text: string }[] }>("/notices")).active; } catch { return null; }
  if (!active.length) return null;
  return (
    <div className="border-b border-line bg-red-wash px-4 py-2 text-center text-sm text-red-ink print:hidden">
      {active[0].text} <Link href={active.length > 1 ? "/notices" : `/notices/${active[0].id}`} className="tap font-medium underline underline-offset-2">{active.length > 1 ? `All ${active.length} notices` : "Details"}</Link>
    </div>
  );
}

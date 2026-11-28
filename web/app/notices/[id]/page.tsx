import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/BackLink";
import { NoticeEditor } from "@/components/NoticeEditor";
import { NoticeMap } from "@/components/NoticeMap";
import { ShareButton } from "@/components/ShareButton";
import { serverApi, serverApiIfFound } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { noticeKind, noticeTitle } from "@/lib/notices";
import { clip, pageMeta } from "@/lib/site";
import type { Notice } from "@/lib/types";

type Full = Notice & { state: "active" | "upcoming" | "resolved" | "expired" };
const STATE: Record<Full["state"], string> = { active: "In effect now", upcoming: "Coming up", resolved: "Resolved", expired: "Ended" };

const load = (id: string) => serverApiIfFound<Full>(`/notices/${encodeURIComponent(id)}`);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const n = await load((await params).id);
  if (!n) return { title: "Notice not found" };
  return pageMeta({ title: noticeTitle(n), description: clip(n.text), path: `/notices/${n.id}`, type: "article" });
}

export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const n = await load((await params).id);
  if (!n) notFound();
  // Only the admin form uses these; the notice still shows if they can't be loaded.
  const [town, all] = await Promise.all([
    serverApi<{ neighbourhoods?: { id: string; name: string; streets?: string[] }[] }>("/town").catch(() => null),
    serverApi<{ active: Notice[]; upcoming?: Notice[]; recent: Notice[] }>("/notices").catch(() => null),
  ]);
  const severities = [...new Set([n.severity, "high", ...[...(all?.active ?? []), ...(all?.upcoming ?? []), ...(all?.recent ?? [])].map((x) => x.severity)])].sort();
  const facts: [string, string | null | undefined][] = [
    ["Street", n.street], ["Neighbourhood", n.neighbourhood?.replace(/-/g, " ")],
    ["Issued", dateTime(n.issued)], ["Takes effect", n.starts ? dateTime(n.starts) : null], ["Expected to end", n.expires ? dateTime(n.expires) : null],
    ["Resolved", n.resolved ? dateTime(n.resolved) : null], ["Source", n.source],
    ["Last updated", n.edited ? dateTime(n.edited) : null],
  ];
  return (
    <article className="mx-auto max-w-2xl space-y-8">
      <BackLink href="/notices">All notices</BackLink>
      <header className="space-y-3 border-b border-line pb-6">
        <span className={`tag ${n.state === "upcoming" ? "tag-blue" : n.state !== "active" ? "tag-plain" : n.severity === "high" ? "tag-red" : "tag-yellow"}`}>{STATE[n.state]}</span>
        <h1 className="page-title">{noticeTitle(n)}</h1>
      </header>
      <p className="lede">{n.text}</p>
      <dl className="card divide-y divide-line !py-2">
        {facts.filter(([, v]) => v).map(([label, value]) => (
          <div key={label} className="grid gap-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className={`min-w-0 break-words text-sm text-ink ${label === "Neighbourhood" ? "capitalize" : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {n.location && <NoticeMap single focus={n.id} notices={[{ ...n, phase: n.state === "active" ? "live" : n.state === "upcoming" ? "upcoming" : "earlier" }]} />}
      <NoticeEditor notice={n} areas={town?.neighbourhoods ?? []} severities={severities} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ShareButton title={noticeTitle(n)} />
          {(n.state === "active" || n.state === "upcoming") && <Link href={`/notices/${n.id}/flyer`} className="chip">Print a flyer</Link>}
        </div>
        <Link href="/notices" className="tap link text-sm">See other {noticeKind(n.kind).toLowerCase()} and town notices</Link>
      </div>
    </article>
  );
}

import type { MetadataRoute } from "next";

import { serverApi } from "@/lib/api";
import { SITE_URL } from "@/lib/qr";
import { gapPath, type Gaps, type Notice } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { items } = await serverApi<{ items: { id: string; last_updated?: string }[] }>("/businesses?limit=100");
  const fixed = ["", "/directory", "/events", "/day", "/news", "/groups", "/artists", "/board", "/notices", "/insights", "/ai", "/privacy"].map((p) => ({ url: `${SITE_URL}${p}` }));
  const [notices, report, events] = await Promise.all([serverApi<{ active: Notice[]; upcoming?: Notice[] }>("/notices"), serverApi<Gaps>("/insights/gaps"), serverApi<{ id: string }[]>("/events")]);
  const creators = await serverApi<{ id: string }[]>("/creators");
  const details = [...[...notices.active, ...(notices.upcoming ?? [])].map((n) => `/notices/${n.id}`), ...report.gaps.map(gapPath), ...events.map((e) => `/events/${e.id}`), ...creators.map((c) => `/artists/${c.id}`)].map((p) => ({ url: `${SITE_URL}${p}` }));
  return [...fixed, ...details, ...items.map((b) => ({ url: `${SITE_URL}/businesses/${b.id}`, lastModified: b.last_updated }))];
}

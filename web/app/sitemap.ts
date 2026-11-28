import type { MetadataRoute } from "next";

import { serverApi } from "@/lib/api";
import { SITE_URL } from "@/lib/qr";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { items } = await serverApi<{ items: { id: string; last_updated?: string }[] }>("/businesses?limit=100");
  const fixed = ["", "/directory", "/events", "/board", "/notices", "/insights"].map((p) => ({ url: `${SITE_URL}${p}` }));
  return [...fixed, ...items.map((b) => ({ url: `${SITE_URL}/businesses/${b.id}`, lastModified: b.last_updated }))];
}

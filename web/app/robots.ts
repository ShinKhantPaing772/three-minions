import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/qr";

export default function robots(): MetadataRoute.Robots {
  // Tickets and what their QR codes open are private to whoever holds the link.
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/owner", "/demo", "/tickets", "/c/", "/events/*/door"] }],
    sitemap: `${SITE_URL}/sitemap.xml` };
}

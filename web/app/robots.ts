import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/qr";

export default function robots(): MetadataRoute.Robots {
  // Tickets and what their QR codes open are private to whoever holds the link. The rest only say
  // "sign in" to anyone not signed in, so there's nothing in them for a search engine. The lists with filters
  // and a random order make a new address for every filter and every visit, so a crawler could follow them
  // forever. Only their plain address is open to crawlers, and it still lists everything.
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/owner", "/demo", "/tickets", "/c/", "/events/*/door",
    "/requests", "/board/mine", "/board/new", "/events/mine", "/events/new", "/events/requests/", "/events/*/edit", "/businesses/new",
    "/directory?", "/artists?", "/groups?", "/day?"] }],
    sitemap: `${SITE_URL}/sitemap.xml` };
}

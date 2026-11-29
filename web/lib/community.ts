/** Local news and community groups, as GET /news and GET /groups return them. */

/** What a story or group points at: a business, place, group, event or topic, with its name. */
export type Ref = { kind: string; id: string; name: string; street?: string | null };

export type Story = {
  id: string; headline: string; summary?: string | null; published: string; section?: string | null; url: string;
  byline?: string | null; outlet: { id: string; name: string; website?: string | null }; about: Ref | null; mentions: Ref[];
};
export type Outlet = { id: string; name: string; kind?: string | null; website?: string | null; stories: number };
export type News = { outlets: Outlet[]; stories: Story[] };

export type Group = {
  id: string; name: string; description?: string | null; kind?: string | null;
  verification: "verified" | "pending" | "unverified"; membership_policy?: "open" | "request" | null;
  website?: string | null; external_url?: string | null;
  meets: { schedule?: string | null; venue: Ref | null } | null;
};

/** Where a reference opens on this site. Places and topics have no page of their own. */
export function refHref(r: Ref): string | null {
  if (r.kind === "business") return `/businesses/${r.id}`;
  if (r.kind === "event") return `/events/${r.id}`;
  if (r.kind === "group") return `/groups#${r.id}`;
  if (r.kind === "creator") return `/artists/${r.id}`;
  return null;
}

/** "fergie-gazette.example" from a full address, so a link says where it goes. */
export function host(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

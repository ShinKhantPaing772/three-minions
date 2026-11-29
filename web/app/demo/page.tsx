import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/PageHeader";

export const metadata: Metadata = { title: "Try Fergie in 2 minutes", robots: { index: false } };

const SCENARIOS: { who: string; items: [string, string, string][] }[] = [
  { who: "Visitor (no account)", items: [
    ["/directory?q=bakery", "Search for a bakery", "Results with today's hours and open-now"],
    ["/businesses/bannock-bakehouse", "Open a business page", "Call, website and map buttons; every fact shows its source and date"],
    ["/insights", "See what Fergie is missing", "Swimming lessons, bike repair, dog groomer and EV charger, with evidence"],
    ["/board/post_001", "Read and share a board post", "Share previews with the post's title; print a flyer with a QR code"],
    ["/events", "See what's on this week", "Every event this week, with how many people are going, as totals only"],
    ["/notices", "Check town notices", "Closures, outages and water notices, each on the town map"],
    ["/news", "Read the local news", "Headlines and short summaries that send you to each outlet's own site"],
    ["/groups", "Find a community group", "When and where each meets, and how to join on the group's own site"],
    ["/artists", "Meet local artists", "Painters, makers, musicians and writers, linked to their own sites"],
  ] },
  { who: "Resident", items: [
    ["/demo/resident?next=/board/new", "Post to the town", "The post waits for an admin before it appears"],
    ["/demo/resident?next=/businesses/hartley-plumbing", "Claim a business", "Choose “I own this business”; the claim goes to the review queue"],
    ["/demo/resident?next=/businesses/highland-grind", "Recommend a business", "Write a shoutout: no stars or scores, and an admin checks it before it shows"],
  ] },
  { who: "Business owner", items: [
    ["/demo/owner?next=/businesses/bannock-bakehouse", "Edit your own page", "Choose “Edit this page”, save, and the public page changes at once"],
    ["/demo/owner?next=/owner", "See who finds you", "Group-level views, calls and searches; small groups are hidden"],
    ["/demo/owner?next=/businesses/bannock-bakehouse/sign", "Print a window sign", "A QR sign that always shows current hours"],
  ] },
  { who: "Admin", items: [
    ["/demo/admin?next=/admin/queue", "Work the review queue", "Claims, edits, shoutouts, reported mistakes, removal requests, posts, reported replies and appeals"],
  ] },
];

export default function Demo() {
  return (
    <div className="space-y-12">
      <PageHeader eyebrow="Demo" title="Try Fergie in 2 minutes">
        <p>Each link opens the right page, signed in as one of the demo accounts where needed. These are the same accounts and the same site everyone uses.</p>
      </PageHeader>
      {SCENARIOS.map((s) => (
        <section key={s.who} data-reveal className="space-y-4">
          <h2 className="section-title">{s.who}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {s.items.map(([href, label, expect]) => (
              <li key={href} className="card card-hover space-y-1">
                <h3 className="card-title"><Link href={href} className="card-link">{label}</Link></h3>
                <p className="text-sm text-muted">{expect}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

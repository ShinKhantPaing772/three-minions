import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Try Fergie in 2 minutes", robots: { index: false } };

const SCENARIOS: { who: string; items: [string, string, string][] }[] = [
  { who: "Visitor (no account)", items: [
    ["/directory?q=bakery", "Search for a bakery", "Results with today's hours and open-now"],
    ["/businesses/bannock-bakehouse", "Open a business page", "Call, website and map buttons; every fact shows its source and date"],
    ["/insights", "See what Fergie is missing", "Swimming lessons, bike repair, dog groomer and EV charger, with evidence"],
    ["/board/post_001", "Read and share a board post", "Share previews with the post's title; print a flyer with a QR code"],
  ] },
  { who: "Resident", items: [
    ["/demo/resident?next=/board/new", "Post to the town", "The post waits for an admin before it appears"],
    ["/demo/resident?next=/businesses/hartley-plumbing", "Claim a business", "Choose “I own this business”; the claim goes to the review queue"],
  ] },
  { who: "Business owner", items: [
    ["/demo/owner?next=/businesses/bannock-bakehouse", "Edit your own page", "Choose “Edit this page”, save, and the public page changes at once"],
    ["/demo/owner?next=/owner", "See who finds you", "Group-level views, calls and searches; small groups are hidden"],
    ["/demo/owner?next=/businesses/bannock-bakehouse/sign", "Print a window sign", "A QR sign that always shows current hours"],
  ] },
  { who: "Admin", items: [
    ["/demo/admin?next=/admin/queue", "Work the review queue", "Claims, edits, reported mistakes, removal requests, posts and reported replies"],
  ] },
];

export default function Demo() {
  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-3xl font-semibold">Try Fergie in 2 minutes</h1>
      <p>Each link opens the right page, signed in as one of the demo accounts where needed. These are the same accounts and the same site everyone uses.</p>
      {SCENARIOS.map((s) => (
        <section key={s.who} className="space-y-2">
          <h2 className="font-semibold">{s.who}</h2>
          <ul className="space-y-2">
            {s.items.map(([href, label, expect]) => (
              <li key={href} className="rounded-lg border border-black/10 dark:border-white/15 p-3">
                <Link href={href} className="font-medium underline">{label}</Link>
                <p className="text-sm opacity-80">{expect}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

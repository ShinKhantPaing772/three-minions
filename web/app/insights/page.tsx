import type { Metadata } from "next";
import Link from "next/link";

import { GapRanking } from "@/components/GapRanking";
import { PageHeader } from "@/components/PageHeader";
import { serverApi } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { pageMeta } from "@/lib/site";
import type { Gaps } from "@/lib/types";

export const metadata: Metadata = pageMeta({
  title: "What Fergie is looking for",
  description: "Things people search for in Fergie and can't find. For anyone thinking of opening a business here.",
  path: "/insights",
});

export default async function Insights() {
  const r = await serverApi<Gaps>("/insights/gaps");
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader title="What Fergie is looking for">
        <p>Things people search for on this site and mostly can&apos;t find in town. Thinking of opening a business? Start here.</p>
        {r.gaps.length > 0 && (
          <p className="meta mt-3">
            {r.searches_analysed.toLocaleString("en-CA")} searches, {dateTime(r.period.from)} to {dateTime(r.period.to)}.{" "}
            <a href="#how" className="link">How we count</a>
          </p>
        )}
      </PageHeader>

      {r.gaps.length ? <GapRanking gaps={r.gaps} min={r.min_visitors} />
        : <p className="empty">No need has reached the privacy limit yet, so there&apos;s nothing to show.</p>}

      <section id="how" className="empty scroll-mt-40 space-y-3">
        <h2 className="card-title">How we count</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>We group searches that mean the same thing.</li>
          <li>The number of people counts each person once, and only people who agreed to be counted.</li>
          {r.min_visitors && <li>A need appears only when at least {r.min_visitors} of those people searched for it. {r.hidden_small_signals} smaller signals are kept private.</li>}
          <li>&quot;Lately&quot; compares the last 4 weeks with the first 4 weeks of the period.</li>
          <li>We never show who searched.</li>
        </ul>
        <p>A search isn&apos;t a promise to buy. Use this list to decide what to ask around about.{" "}
          <Link href="/directory" className="link">See what Fergie already has</Link>.</p>
      </section>
    </div>
  );
}

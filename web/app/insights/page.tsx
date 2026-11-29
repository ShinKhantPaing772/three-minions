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
  description: "Searches on Fergie's site that mostly find nothing. For anyone thinking of opening a business here.",
  path: "/insights",
});

export default async function Insights() {
  const r = await serverApi<Gaps>("/insights/gaps");
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader title="What Fergie is looking for">
        <p>Things people search for on this site where most searches find nothing. Thinking of opening a business? Start here.</p>
        {r.gaps.length > 0 && (
          <p className="meta mt-3">
            {r.searches_analysed.toLocaleString("en-CA")} searches, {dateTime(r.period.from)} to {dateTime(r.period.to)}.{" "}
            <a href="#how" className="link">How we count</a>
          </p>
        )}
      </PageHeader>

      {r.gaps.length ? <GapRanking gaps={r.gaps} min={r.min_visitors} windows={r.windows} weeks={r.window_weeks} />
        : <p className="empty">No need has reached the privacy limit yet, so there&apos;s nothing to show.</p>}

      <section id="how" className="empty scroll-mt-40 space-y-3">
        <h2 className="card-title">How we count</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>We group searches that mean the same thing.</li>
          <li>Counts of people, including the comparison of weeks and the share from outside Fergie, include only people who agreed to be counted, each once. The number of searches and the share that found nothing include every search.</li>
          {r.min_visitors && <li>A need appears only when at least {r.min_visitors} of those people searched for it. {r.hidden_small_signals} smaller signals are kept private.</li>}
          {r.min_visitors && <li>We don&apos;t publish a count of fewer than {r.min_visitors} people. The share from outside Fergie appears only when at least {r.min_visitors} people were outside and at least {r.min_visitors} weren&apos;t.</li>}
          {r.count_step && <li>Each point on a line counts the people who searched in the {r.window_weeks} weeks up to it, so neighbouring points share some weeks. The numbers are rounded down to a multiple of {r.count_step}, which makes a hidden one much harder to work out.</li>}
          {r.count_step && <li>&quot;Lately&quot; compares the last point with the first. We say more or fewer only when the rounded and hidden numbers make that certain.</li>}
          {r.weeks && <li>We look at {r.weeks} weeks, ending with the last week that had enough searches to compare (at least a quarter of a usual week). That way a few new searches can&apos;t make every need look like it&apos;s fading, but very new searches may not show yet.</li>}
          <li>We never show who searched.</li>
        </ul>
        <p>A search isn&apos;t a promise to buy. Use this list to decide what to ask around about.{" "}
          <Link href="/directory" className="link">See what Fergie already has</Link>.</p>
      </section>
    </div>
  );
}

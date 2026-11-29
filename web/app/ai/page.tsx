import type { Metadata } from "next";
import Link from "next/link";

import { McpTry } from "@/components/McpTry";
import { PageHeader } from "@/components/PageHeader";
import { API_URL } from "@/lib/api";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Ask your AI about Fergie",
  description: "Connect Fergie's directory, events and notices to the AI assistant you already use, and learn how to check what it tells you.",
  path: "/ai",
});

const QUESTIONS = [
  "Which bakeries in Fergie are open right now, and is any of them step-free?",
  "I need a plumber this weekend. Who's listed, and what are their hours?",
  "What's on in Fergie this week that's free and good for kids?",
  "Are there any road closures or water notices I should know about?",
  "Is there a running group or a choir I could join?",
];

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3">
      <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-blue-wash font-semibold text-blue-ink">{n}</span>
      <div className="space-y-1.5"><h3 className="font-medium text-ink">{title}</h3>{children}</div>
    </li>
  );
}

export default function AskYourAI() {
  const server = `${API_URL}/mcp`;
  return (
    <div className="mx-auto max-w-3xl space-y-12">
      <PageHeader eyebrow="Learn" title="Ask your AI about Fergie">
        <p>If you use an AI assistant such as Claude, you can connect it to Fergie. Then you can ask it about local shops, events and town notices in your own words, and it answers from this site&apos;s up-to-date listings instead of guessing.</p>
      </PageHeader>

      <section className="space-y-3" aria-labelledby="what">
        <h2 id="what" className="section-title">What this is, in plain words</h2>
        <p>An AI assistant only knows what it was trained on, which is often old or wrong about a small town. The <a href="https://modelcontextprotocol.io" rel="noopener" className="link">Model Context Protocol</a> (MCP) is an open standard that lets an assistant look things up in a trusted place while it answers you. Fergie runs an MCP server: a door your assistant can knock on to read the same public listings you see here.</p>
        <p>It can only <strong>read</strong>. It can&apos;t post, edit, book, buy or sign in, and it never sees anyone&apos;s account or what you&apos;ve done on this site. You don&apos;t need a Fergie account to use it.</p>
      </section>

      <section className="space-y-4" aria-labelledby="connect">
        <h2 id="connect" className="section-title">Connect it in three steps</h2>
        <ol className="space-y-5">
          <Step n={1} title="Copy Fergie's server address">
            <p className="rounded-lg border border-line bg-bone px-3 py-2 font-mono text-sm break-all">{server}</p>
          </Step>
          <Step n={2} title="Add it to your assistant">
            <p className="text-sm">Look in your assistant&apos;s settings for <em>connectors</em>, <em>integrations</em> or <em>MCP servers</em>, choose to add a custom one, and paste the address. In Claude, that&apos;s a custom connector. Any app that supports remote MCP servers over HTTP works the same way. No key or password is needed.</p>
          </Step>
          <Step n={3} title="Ask a question about Fergie">
            <p className="text-sm">Start a new chat and ask. When the assistant uses Fergie, it usually shows that it called a tool, such as <code className="rounded bg-bone px-1">search_businesses</code>.</p>
          </Step>
        </ol>
      </section>

      <section className="space-y-3" aria-labelledby="ask">
        <h2 id="ask" className="section-title">Things to try asking</h2>
        <ul className="space-y-2">
          {QUESTIONS.map((q) => <li key={q} className="rounded-lg border border-line bg-surface px-4 py-3">&ldquo;{q}&rdquo;</li>)}
        </ul>
      </section>

      <section className="card space-y-4" aria-labelledby="see">
        <h2 id="see" className="section-title">See what your assistant sees</h2>
        <p className="text-sm">Nothing about this is secret. Pick a question to see the request an assistant sends and the exact answer Fergie gives back.</p>
        <McpTry />
      </section>

      <section className="space-y-3" aria-labelledby="check">
        <h2 id="check" className="section-title">Check before you rely on it</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong>Follow the link.</strong> Every answer comes with a link to the page here. Open it before you drive over, especially for hours.</li>
          <li><strong>&ldquo;Not known&rdquo; means not known.</strong> If a listing doesn&apos;t give hours or access, Fergie says so. If your assistant fills the gap with a guess, it&apos;s guessing.</li>
          <li><strong>Look at the date.</strong> Each fact says where it came from and when it was last checked. Older facts are worth a quick call.</li>
          <li><strong>Call or book with the business directly.</strong> The answers include the business&apos;s own phone, website and booking link. Fergie doesn&apos;t take bookings or payments, and neither does your assistant through Fergie.</li>
          <li><strong>Keep personal details out of the chat</strong> unless you&apos;re comfortable with your assistant&apos;s own privacy policy. Fergie never receives what you type to your assistant, only the search it sends.</li>
        </ul>
      </section>

      <section className="space-y-2" aria-labelledby="tools">
        <h2 id="tools" className="section-title">What it can look up</h2>
        <p className="text-sm">Businesses (search by what they do, category, open now or what they offer, and the full listing with where each fact came from), events coming up, town notices, local news headlines with links to the outlets, and community groups. These are the same public pages anyone can read: the <Link href="/directory" className="link">directory</Link>, <Link href="/events" className="link">events</Link>, <Link href="/notices" className="link">notices</Link>, <Link href="/news" className="link">news</Link> and <Link href="/groups" className="link">groups</Link>.</p>
        <p className="meta">Searches made through an assistant aren&apos;t counted in &ldquo;What Fergie needs&rdquo;, because they aren&apos;t a visit to this site.</p>
      </section>
    </div>
  );
}

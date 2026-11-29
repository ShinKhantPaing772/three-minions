import Link from "next/link";

const LINKS: [string, string][] = [["/directory", "Directory"], ["/events", "Events"], ["/day", "A day in Fergie"], ["/news", "News"], ["/groups", "Groups"], ["/artists", "Artists"], ["/board", "Board"],
  ["/notices", "Notices"], ["/insights", "What Fergie needs"], ["/ai", "Ask your AI"], ["/demo", "Try the demo"], ["/privacy", "Privacy & terms"]];

export function SiteFooter() {
  return (
    // Extra bottom space keeps the links clear of the cookie choice on a first visit.
    <footer className="border-t border-line bg-bone pb-32">
      <div className="mx-auto flex max-w-5xl flex-wrap items-baseline justify-between gap-6 px-4 py-10 sm:px-6">
        <p className="font-serif text-2xl tracking-tight text-ink">Fergie</p>
        <ul className="flex flex-wrap gap-x-6 text-sm">
          {LINKS.map(([href, label]) => <li key={href}><Link href={href} className="link inline-flex min-h-11 items-center">{label}</Link></li>)}
        </ul>
      </div>
    </footer>
  );
}

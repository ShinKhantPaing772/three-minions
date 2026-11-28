"use client";

import Link from "next/link";

/** Shown when a page can't load, usually because the server is waking up or unreachable. */
export default function Error({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-md space-y-5 py-8 text-center">
      <h1 className="page-title">This page didn&apos;t load</h1>
      <p>Fergie&apos;s server may be starting up. Wait a minute, then try again.</p>
      <div className="flex flex-wrap justify-center gap-2">
        {/* A full reload fetches the page from the server again. */}
        <button onClick={() => { reset(); window.location.reload(); }} className="btn btn-primary">Try again</button>
        <Link href="/" className="btn btn-secondary">Go to the home page</Link>
      </div>
    </div>
  );
}

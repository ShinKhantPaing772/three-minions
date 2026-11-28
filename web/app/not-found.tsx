import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md space-y-5 py-8 text-center">
      <h1 className="page-title">We can&apos;t find that page</h1>
      <p>The link may be old, or the listing or post isn&apos;t public.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/directory" className="btn btn-primary">Search the directory</Link>
        <Link href="/board" className="btn btn-secondary">Read the board</Link>
      </div>
    </div>
  );
}

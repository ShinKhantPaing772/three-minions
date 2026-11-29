import Link from "next/link";

/** Said on a resident's road closure post, so it isn't mistaken for the town's own alert. */
export function NotTownAlert() {
  return (
    <p className="rounded-md bg-bone px-3 py-2 text-sm text-body">
      <strong className="font-semibold text-ink">Not an official alert.</strong>{" "}
      {/* Raised above the card's own link, which covers the whole card. */}
      <Link href="/notices" className="link relative z-10">See town notices</Link>
    </p>
  );
}

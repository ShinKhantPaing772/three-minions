import { notFound } from "next/navigation";

import { PrintButton } from "@/components/PrintButton";
import { serverApiIfFound } from "@/lib/api";
import { qrSvg } from "@/lib/qr";
import type { Business } from "@/lib/types";

const DAYS: [string, string][] = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]];

/** A shop-window sign: scan to see hours, call or book, always current (Corkboard bounty). */
export default async function Sign({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await serverApiIfFound<Business>(`/businesses/${id}`);
  if (!b) notFound();
  const qr = await qrSvg(`/businesses/${id}`);
  return (
    <div className="mx-auto max-w-md space-y-5 text-center">
      <PrintButton />
      <h1 className="page-title">{b.name}</h1>
      <div className="mx-auto w-56" dangerouslySetInnerHTML={{ __html: qr }} />
      <p className="text-lg">Scan for today&apos;s hours, deals and how to reach us.</p>
      {b.hours ? (
        <table className="mx-auto text-sm"><tbody>
          {DAYS.map(([d, l]) => <tr key={d}><td className="pr-4 text-left">{l}</td><td className="text-left">{b.hours?.[d]?.length ? b.hours[d].map(([o, c]) => `${o}–${c}`).join(", ") : "Closed"}</td></tr>)}
        </tbody></table>
      ) : <p className="text-sm">Hours not known.</p>}
      <p className="text-xs">Hours as of {b.last_updated}. The QR code always shows the latest.</p>
    </div>
  );
}

"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** A QR code drawn in the browser, so a private ticket's code never passes through a page another server renders. */
export function TicketQr({ value, label, className = "" }: { value: string; label: string; className?: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((s) => { if (live) setSvg(s); }).catch(() => {});
    return () => { live = false; };
  }, [value]);
  return <div role="img" aria-label={label} className={`bg-white [&>svg]:block [&>svg]:size-full ${className}`}
    dangerouslySetInnerHTML={svg ? { __html: svg } : undefined} />;
}

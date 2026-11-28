import QRCode from "qrcode";

import { SITE_URL } from "@/lib/site";

export { SITE_URL };

/** An SVG QR code for a path on our site, tagged so scans show up (as a group count) in insights. */
export async function qrSvg(path: string): Promise<string> {
  const url = `${SITE_URL}${path}${path.includes("?") ? "&" : "?"}src=qr`;
  return QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}

import QRCode from "qrcode";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** An SVG QR code for a path on our site, tagged so scans show up (as a group count) in insights. */
export async function qrSvg(path: string): Promise<string> {
  const url = `${SITE_URL}${path}${path.includes("?") ? "&" : "?"}src=qr`;
  return QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}

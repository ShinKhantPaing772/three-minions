import { ImageResponse } from "next/og";

import { SITE_URL } from "@/lib/site";

export const OG_SIZE = { width: 1200, height: 630 };

/** Same palette as globals.css. */
const C = { canvas: "#fbfbfa", ink: "#111111", body: "#2f3437", muted: "#6f6e6a", line: "#d6d5d1", wash: "#fbf3db" };

type Card = {
  /** Small label above the title, e.g. the business category. */
  eyebrow: string;
  title: string;
  /** One supporting line, e.g. a street address. Only public facts. */
  detail?: string;
};

/**
 * The share-preview image for any page. Only show facts that stay true for weeks:
 * link previews get cached, so nothing time-sensitive like "Open now" goes here.
 */
export function ogCard({ eyebrow, title, detail }: Card) {
  const host = SITE_URL.replace(/^https?:\/\//, "");
  const size = title.length > 60 ? 60 : title.length > 32 ? 76 : 92;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.canvas, padding: "72px 80px", position: "relative" }}>
        <div style={{ position: "absolute", right: -120, top: -120, width: 480, height: 480, borderRadius: 9999, background: C.wash, display: "flex" }} />
        <div style={{ display: "flex", fontSize: 28, letterSpacing: 4, textTransform: "uppercase", color: C.muted }}>{eyebrow}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", fontSize: size, lineHeight: 1.05, fontWeight: 700, color: C.ink, letterSpacing: -2 }}>{title}</div>
          {detail ? <div style={{ display: "flex", fontSize: 34, color: C.body }}>{detail}</div> : null}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `2px solid ${C.line}`, paddingTop: 28, fontSize: 28, color: C.muted }}>
          <div style={{ display: "flex", fontWeight: 700, color: C.ink }}>Fergie, Ontario</div>
          <div style={{ display: "flex" }}>{host}</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}

/** Load data for an image, but never fail: a broken preview is worse than a plain one. */
export async function safely<T>(load: () => Promise<T | null>): Promise<T | null> {
  try { return await load(); } catch { return null; }
}

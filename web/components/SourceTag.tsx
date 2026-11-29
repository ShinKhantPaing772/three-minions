/** How each kind of news outlet looks: a colour and a drawing. Outlets of a kind we haven't met get the plain one. */
const LOOKS: Record<string, { key: string; path: string }> = {
  "radio station": { key: "radio", path: "M4 9h16v11H4zM7 9l10-5M9 14.5a2 2 0 1 0 0 .01M14 13h3M14 16h3" },
  "weekly newspaper": { key: "paper", path: "M4 5h13v15H6a2 2 0 0 1-2-2zM17 9h3v9a2 2 0 0 1-2 2M7 9h7M7 13h7M7 16h4" },
  "regional news site": { key: "web", path: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" },
};
const PLAIN = { key: "other", path: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" };

export const sourceLook = (kind?: string | null) => LOOKS[kind ?? ""] ?? PLAIN;

export function SourceIcon({ kind, size = 15 }: { kind?: string | null; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="kind-icon shrink-0">
      <path d={sourceLook(kind).path} />
    </svg>
  );
}

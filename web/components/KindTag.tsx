import { kindName } from "@/lib/board";

/** One simple line drawing for each type of board post. */
const ICONS: Record<string, string> = {
  lost_found: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.5 15.5L20 20",
  road_closure: "M12 4l9 16H3zM12 10v4M12 17h.01",
  looking_for: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5h.01",
  help_offered: "M12 20s-8-4.6-8-10.2A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 8 2.2C20 15.4 12 20 12 20z",
  event: "M4 6h16v14H4zM4 10h16M9 4v4M15 4v4",
  general: "M4 5h16v11H10l-4 4v-4H4z",
};

export function KindIcon({ kind, size = 15 }: { kind: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="kind-icon shrink-0">
      <path d={ICONS[kind] ?? ICONS.general} />
    </svg>
  );
}

/** A post's type, told three ways so it's easy to pick out: its own colour, a drawing and its name.
 *  The name carries the meaning, so nothing depends on telling the colours apart. */
export function KindTag({ kind, label }: { kind: string; label?: string }) {
  return (
    <span className={`kind-${kind} kind-tag`}>
      <KindIcon kind={kind} />
      {label ?? kindName(kind)}
    </span>
  );
}

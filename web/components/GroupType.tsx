/** How each type of group looks and is named. A type we haven't met gets the plain one and its own name. */
const TYPES: Record<string, { label: string; path: string }> = {
  sports: { label: "Sports", path: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M3 12h18M5.6 5.6c3.5 3 3.5 9.8 0 12.8M18.4 5.6c-3.5 3-3.5 9.8 0 12.8" },
  club: { label: "Clubs", path: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.5 2.7-6 6-6s6 2.500 6 6M16 4.500a3.500 3.500 0 0 1 0 6.500M17.500 14.500c2.100.7 3.500 2.800 3.500 5.500" },
  service: { label: "Service", path: "M12 20s-8-4.6-8-10.2A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 8 2.2C20 15.4 12 20 12 20z" },
  heritage: { label: "Heritage", path: "M3 9l9-5 9 5zM5 20h14M6 10v8M10 10v8M14 10v8M18 10v8" },
  arts: { label: "Arts", path: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" },
  parents: { label: "Parents", path: "M12 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21v-3a6 6 0 0 1 12 0v3" },
  faith: { label: "Faith", path: "M12 3v18M7 8h10" },
  online: { label: "Online", path: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" },
};
const PLAIN = "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5";

export const typeLabel = (kind: string) => TYPES[kind]?.label ?? kind.charAt(0).toUpperCase() + kind.slice(1).replace(/_/g, " ");
export const typeClass = (kind?: string | null) => `group-${kind && TYPES[kind] ? kind : "other"}`;

export function TypeIcon({ kind, size = 15 }: { kind?: string | null; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="kind-icon shrink-0">
      <path d={TYPES[kind ?? ""]?.path ?? PLAIN} />
    </svg>
  );
}

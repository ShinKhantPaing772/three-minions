import { family, FAMILY_LABEL, type Family } from "@/lib/creators";

const ICONS: Record<Family, string> = {
  art: "M12 3a9 9 0 1 0 0 18c1.400 0 2-.900 2-1.800 0-1.600-1.300-1.700-1.300-3 0-1 .800-1.700 1.900-1.700H17a4 4 0 0 0 4-4C21 6 17 3 12 3zM7.500 12h.010M9 8h.010M14 7.500h.010M17.500 10h.010",
  craft: "M4 20l8-8M14 4l6 6-4 4-6-6zM10 8l-3 3",
  music: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  words: "M4 20c4-1 6-3 8-6l7-10c-5 1-10 4-12 9-1 2.500-2 4.500-3 7zM8 14h6",
  other: "M12 3l2.600 5.800 6.400.700-4.800 4.300 1.300 6.200L12 17l-5.500 3 1.300-6.200L3 9.500l6.400-.700z",
};

/** The class that colours a card, tag or filter for one kind of work. */
export const familyClass = (f: Family) => `creator-${f}`;

export function FamilyIcon({ of, size = 15 }: { of: Family; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="kind-icon shrink-0">
      <path d={ICONS[of]} />
    </svg>
  );
}

/** A creator's own word for what they do, in the colour and drawing of its kind. */
export function DisciplineTag({ discipline }: { discipline?: string | null }) {
  const f = family(discipline);
  return <span className={`${familyClass(f)} kind-tag`}><FamilyIcon of={f} />{discipline || FAMILY_LABEL[f]}</span>;
}

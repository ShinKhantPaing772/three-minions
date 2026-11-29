export const KIND_NAMES: Record<string, string> = { lost_found: "Lost & found", road_closure: "Road closure", looking_for: "Looking for",
  help_offered: "Help offered", event: "Event", general: "General" };
export const kindName = (kind: string) => KIND_NAMES[kind] ?? kind.replace(/_/g, " ");

/** The day a post went on the board, only when that's not the day it was written. */
export const laterBoardDay = (p: { created: string; published?: string | null }) =>
  p.published && p.published.slice(0, 10) !== p.created.slice(0, 10) ? p.published.slice(0, 10) : null;

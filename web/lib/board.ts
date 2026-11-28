export const KIND_NAMES: Record<string, string> = { lost_found: "Lost & found", road_closure: "Road closure", looking_for: "Looking for",
  help_offered: "Help offered", event: "Event", general: "General" };
export const kindName = (kind: string) => KIND_NAMES[kind] ?? kind.replace(/_/g, " ");

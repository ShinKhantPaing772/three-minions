export type LatLon = { lat: number; lon: number };
export type MapPlace = { id: string; name: string; landmark?: boolean; geo: LatLon };
export type MapBusiness = { id: string; name: string; subcategory?: string; category: string; status: string;
  open_now: boolean | null; geo?: LatLon; address?: { street?: string; neighbourhood?: string } };

/** The middle of town, used as "where you are" in every direction. Fergie's coordinates are fictional. */
export const MARKET_SQUARE: LatLon = { lat: 43.70475, lon: -80.37835 };

/** A position on the "Web Mercator" square that online maps use: 0 to 1, west to east and north to south. */
export function world(p: LatLon) {
  const sin = Math.sin((p.lat * Math.PI) / 180);
  return { x: (p.lon + 180) / 360, y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI) };
}
/** Ground metres across that square at Fergie's latitude. */
export const metresPerWorld = 40_075_016.686 * Math.cos((MARKET_SQUARE.lat * Math.PI) / 180);

/**
 * Metres east and north of Market Square. Using the same projection as the map images keeps
 * every place exactly where its coordinates fall on them; at a town's size, distances stay true.
 */
export function metres(p: LatLon) {
  const a = world(p), o = world(MARKET_SQUARE);
  // Rounded to 10 cm: the server and the browser can differ in the last digits of sin and log,
  // and React needs both to draw exactly the same thing.
  const tenth = (v: number) => Math.round(v * 10) / 10;
  return { east: tenth((a.x - o.x) * metresPerWorld), north: tenth((o.y - a.y) * metresPerWorld) };
}

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/** "350 m north-east of Market Square", measured in a straight line. */
export function fromSquare(p: LatLon): string {
  const { east, north } = metres(p);
  const distance = Math.hypot(east, north);
  if (distance < 60) return "At Market Square";
  const bearing = (Math.atan2(east, north) * 180) / Math.PI;
  const way = COMPASS[Math.round(((bearing + 360) % 360) / 45) % 8];
  const far = distance < 975 ? `${Math.round(distance / 50) * 50} m` : `${(distance / 1000).toFixed(1)} km`;
  return `${far} ${way} of Market Square`;
}

/** Five kinds of place. Each has its own colour and its own shape, so colour is never the only clue. */
export const GROUPS = [
  { id: "eat", label: "Food and markets", colour: "#b84a0a", shape: "circle", categories: ["food-drink", "farms-markets"] },
  { id: "shop", label: "Shopping", colour: "#1d5fa8", shape: "square", categories: ["shopping"] },
  { id: "care", label: "Health, care and pets", colour: "#2f6b3a", shape: "triangle", categories: ["health", "personal-care", "pets"] },
  { id: "services", label: "Trades and services", colour: "#5b3a99", shape: "diamond", categories: ["home-trades", "professional", "auto-transport"] },
  { id: "visit", label: "Arts, community and stays", colour: "#a8206b", shape: "hexagon", categories: ["arts-culture", "community", "lodging-tourism"] },
] as const;
export type Group = (typeof GROUPS)[number] | { id: "other"; label: string; colour: string; shape: "circle"; categories: readonly string[] };
export const groupOf = (category: string): Group =>
  GROUPS.find((g) => (g.categories as readonly string[]).includes(category)) ?? { id: "other", label: "Other", colour: "#55544f", shape: "circle", categories: [] };

/** An outline for each shape, centred on 0,0 with the given radius. */
export function shapePath(shape: string, r: number): string {
  const poly = (points: [number, number][]) => `M${points.map(([x, y]) => `${(x * r).toFixed(2)} ${(y * r).toFixed(2)}`).join("L")}Z`;
  if (shape === "square") return poly([[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]]);
  if (shape === "triangle") return poly([[0, -1.2], [1.1, 0.8], [-1.1, 0.8]]);
  if (shape === "diamond") return poly([[0, -1.25], [1.15, 0], [0, 1.25], [-1.15, 0]]);
  if (shape === "hexagon") return poly([[-0.55, -1], [0.55, -1], [1.15, 0], [0.55, 1], [-0.55, 1], [-1.15, 0]]);
  return `M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
}

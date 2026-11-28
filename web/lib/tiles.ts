import { MARKET_SQUARE, metresPerWorld, world } from "./geo";

/** OpenStreetMap's standard map images. See https://operations.osmfoundation.org/policies/tiles/ */
const TILE_URL = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const TILE_PIXELS = 256;
const MAX_ZOOM = 19;

export type Tile = { key: string; url: string; x: number; y: number; size: number };

/**
 * The images that cover what's on screen, and no others: nothing is fetched ahead.
 * `centre` is in metres from Market Square and `scale` is screen pixels per metre.
 */
export function tilesFor(centre: { east: number; north: number }, scale: number, width: number, height: number): Tile[] {
  const origin = world(MARKET_SQUARE);
  const zoom = Math.max(10, Math.min(MAX_ZOOM, Math.round(Math.log2((metresPerWorld * scale) / TILE_PIXELS))));
  const across = 2 ** zoom;
  const size = (metresPerWorld / across) * scale;
  // The screen's left and top edges, as positions on the whole-world square.
  const left = origin.x + (centre.east - width / 2 / scale) / metresPerWorld;
  const top = origin.y - (centre.north + height / 2 / scale) / metresPerWorld;
  const tiles: Tile[] = [];
  for (let tx = Math.floor(left * across); (tx / across - left) * metresPerWorld * scale < width; tx++) {
    for (let ty = Math.floor(top * across); (ty / across - top) * metresPerWorld * scale < height; ty++) {
      tiles.push({ key: `${zoom}/${tx}/${ty}`, url: TILE_URL(zoom, tx, ty), size,
        x: (tx / across - left) * metresPerWorld * scale, y: (ty / across - top) * metresPerWorld * scale });
    }
  }
  return tiles;
}

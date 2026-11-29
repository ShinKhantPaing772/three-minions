import { metres, MARKET_SQUARE, type LatLon } from "@/lib/geo";
import { tilesFor } from "@/lib/tiles";

const WIDTH = 480, HEIGHT = 380, EDGE = 44;

/**
 * Where the stops are, numbered in order, on an OpenStreetMap background. It's a picture, not a tool:
 * every stop and the way to it are also written out in the list. The dashed line joins stops in order
 * and is not a route to follow.
 */
export function PlanMap({ stops }: { stops: { id: string; name: string; geo: LatLon }[] }) {
  const points = stops.map((s) => metres(s.geo));
  const fit = [...points, metres(MARKET_SQUARE)];
  const easts = fit.map((p) => p.east), norths = fit.map((p) => p.north);
  const spanE = Math.max(500, Math.max(...easts) - Math.min(...easts)), spanN = Math.max(400, Math.max(...norths) - Math.min(...norths));
  const scale = Math.min((WIDTH - EDGE * 2) / spanE, (HEIGHT - EDGE * 2) / spanN);
  const centre = { east: (Math.max(...easts) + Math.min(...easts)) / 2, north: (Math.max(...norths) + Math.min(...norths)) / 2 };
  const at = (p: { east: number; north: number }) => ({ x: WIDTH / 2 + (p.east - centre.east) * scale, y: HEIGHT / 2 - (p.north - centre.north) * scale });
  const drawn = points.map(at);
  // Stops very close together are nudged apart, so every number can be read.
  drawn.forEach((p, i) => {
    for (let tries = 0; tries < 6 && drawn.slice(0, i).some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 22); tries++) { p.x += 14; p.y -= 12; }
  });
  const square = at(metres(MARKET_SQUARE));

  return (
    <figure className="space-y-2">
      <div className="relative overflow-hidden rounded-xl border border-line bg-bone">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block w-full" role="img"
          aria-label={`Map of the ${stops.length} stops, numbered in the order of the list. North is at the top.`}>
          {tilesFor(centre, scale, WIDTH, HEIGHT).map((t) => (
            <image key={t.key} href={t.url} x={t.x} y={t.y} width={t.size + 0.5} height={t.size + 0.5} opacity="0.75" />
          ))}
          <polyline points={drawn.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#111111" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" />
          <path transform={`translate(${square.x} ${square.y})`} d="M0-9 2.700-2.700 9-2.700 3.600 1.800 5.400 8.100 0 4.500-5.400 8.100-3.600 1.800-9-2.700-2.700-2.700Z" fill="#ffffff" stroke="#111111" strokeWidth="1.5" />
          {drawn.map((p, i) => (
            <g key={stops[i].id} transform={`translate(${p.x} ${p.y})`}>
              <title>{`${i + 1}. ${stops[i].name}`}</title>
              <circle r="13" fill="#111111" stroke="#ffffff" strokeWidth="2" />
              <text textAnchor="middle" dominantBaseline="central" fontSize="14" fontWeight="700" fill="#ffffff">{i + 1}</text>
            </g>
          ))}
        </svg>
        <p className="absolute bottom-1 right-1 rounded bg-surface/90 px-1.5 py-0.5 text-[0.7rem] leading-tight text-ink">
          <a href="https://www.openstreetmap.org/copyright" rel="noopener" className="underline">© OpenStreetMap contributors</a>
        </p>
      </div>
      <figcaption className="meta">☆ is Market Square. North is at the top. The dotted line shows the order, not a route.</figcaption>
    </figure>
  );
}

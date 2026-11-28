"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Pagination } from "@/components/Pagination";
import { fromSquare, GROUPS, groupOf, MARKET_SQUARE, metres, shapePath, type MapBusiness, type MapPlace } from "@/lib/geo";
import { tilesFor } from "@/lib/tiles";

const AREAS: [string, string][] = [["", "Whole town"], ["downtown", "Downtown"], ["north-ward", "North Ward"], ["mill-flats", "Mill Flats"],
  ["bardsley-corners", "Bardsley Corners"], ["orchard-hill", "Orchard Hill"]];
const areaName = (id: string) => AREAS.find(([a]) => a === id)?.[1] ?? id.replace(/-/g, " ");
type Pt = { east: number; north: number };
const LIST_PAGE = 10;

export function Marker({ category, size = 7 }: { category: string; size?: number }) {
  const g = groupOf(category);
  const box = size * 2.8;
  return (
    <svg width={box} height={box} viewBox={`${-box / 2} ${-box / 2} ${box} ${box}`} aria-hidden="true" className="shrink-0">
      <path d={shapePath(g.shape, size)} fill={g.colour} />
    </svg>
  );
}

/**
 * Fergie's places on an OpenStreetMap background, with north at the top. Fergie is fictional,
 * so the map always says its places aren't real ones on those real streets.
 * `single` shows one business with the landmarks around it, for its own page.
 */
export function TownMap({ businesses, places, focus, single }: { businesses: MapBusiness[]; places: MapPlace[]; focus?: string; single?: boolean }) {
  const start = businesses.find((b) => b.id === focus);
  const [selected, setSelected] = useState<string | null>(single ? (businesses[0]?.id ?? null) : (start?.id ?? null));
  const [hover, setHover] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [area, setArea] = useState(start?.address?.neighbourhood && start.address.neighbourhood !== "rural" ? start.address.neighbourhood : "");
  const [zoom, setZoom] = useState(1);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  // Map images are only asked for once the real size is known, so none are fetched for nothing.
  const [measured, setMeasured] = useState(false);
  const [failed, setFailed] = useState(false);
  // Changing this asks for the map images again after a failure.
  const [attempt, setAttempt] = useState(0);
  const [pan, setPan] = useState({ east: 0, north: 0 });
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  // null means "show the page that holds the chosen place", so a choice made on the map is visible in the list.
  const [listPage, setListPage] = useState<number | null>(null);
  const choose = (id: string | null) => { setSelected(id); setPan({ east: 0, north: 0 }); };

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => { setWidth(Math.max(240, entry.contentRect.width)); setMeasured(true); });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const narrow = width < 420;
  const height = Math.round(width * (single ? (narrow ? 0.95 : 0.62) : width < 480 ? 1 : 0.75));
  const placed = businesses.filter((b) => b.geo);
  const shown = placed.filter((b) => !hidden.includes(groupOf(b.category).id));
  const chosen = shown.find((b) => b.id === selected) ?? null;

  // What the view has to fit: one area, everything shown, or one business and Market Square.
  const inArea = area ? shown.filter((b) => b.address?.neighbourhood === area) : shown;
  const fit: Pt[] = (inArea.length ? inArea : shown).map((b) => metres(b.geo!));
  if (single || !fit.length) fit.push(metres(MARKET_SQUARE));
  const easts = fit.map((p) => p.east), norths = fit.map((p) => p.north);
  const spanE = Math.max(500, Math.max(...easts) - Math.min(...easts)), spanN = Math.max(400, Math.max(...norths) - Math.min(...norths));
  const scale = Math.min((width - 72) / spanE, (height - 72) / spanN) * zoom;
  // Zooming closes in on the chosen place, if there is one.
  const home: Pt = zoom > 1 && chosen ? metres(chosen.geo!)
    : { east: (Math.max(...easts) + Math.min(...easts)) / 2, north: (Math.max(...norths) + Math.min(...norths)) / 2 };
  const centre: Pt = { east: home.east + pan.east, north: home.north + pan.north };
  const tiles = measured ? tilesFor(centre, scale, width, height) : [];
  const at = (p: Pt) => ({ x: width / 2 + (p.east - centre.east) * scale, y: height / 2 - (p.north - centre.north) * scale });
  const onScreen = (p: { x: number; y: number }) => p.x > -10 && p.x < width + 10 && p.y > -10 && p.y < height + 10;

  const barMetres = [2000, 1000, 500, 200, 100, 50].find((m) => m * scale <= width * 0.28) ?? 50;
  const closeUp = width / scale < 2200;
  const areaLabels = !area && !single && zoom === 1 ? AREAS.slice(1).flatMap(([id, name]) => {
    const mine = placed.filter((b) => b.address?.neighbourhood === id).map((b) => metres(b.geo!));
    if (!mine.length) return [];
    // Mill Flats sits just below downtown, so its name goes underneath to keep the two apart.
    const below = id === "mill-flats";
    const point = at({ east: mine.reduce((a, p) => a + p.east, 0) / mine.length, north: (below ? Math.min : Math.max)(...mine.map((p) => p.north)) });
    // Keeps the whole name inside the map: about 3.9px per character on each side.
    const half = name.length * 3.9 + 4;
    return [{ id, name, x: Math.min(width - half, Math.max(half, point.x)), y: point.y + (below ? 26 : -12) }];
  }) : [];
  // The chosen and pointed-at places are drawn last, so they sit on top.
  const drawn = [...shown].sort((a, b) => Number(a.id === selected || a.id === hover) - Number(b.id === selected || b.id === hover));
  const labelled = drawn.filter((b) => b.id === hover || b.id === selected);
  const nearestFirst = [...(area && inArea.length ? inArea : shown)].sort((a, b) => {
    const [p, q] = [metres(a.geo!), metres(b.geo!)];
    return Math.hypot(p.east, p.north) - Math.hypot(q.east, q.north);
  });
  const listPages = Math.max(1, Math.ceil(nearestFirst.length / LIST_PAGE));
  const chosenAt = nearestFirst.findIndex((b) => b.id === selected);
  const listAt = Math.min(listPages, listPage ?? (chosenAt >= 0 ? Math.floor(chosenAt / LIST_PAGE) + 1 : 1));
  const listed = nearestFirst.slice((listAt - 1) * LIST_PAGE, listAt * LIST_PAGE);
  const text = { paintOrder: "stroke" as const, stroke: "#fbfbfa", strokeWidth: 4, strokeLinejoin: "round" as const };
  // A label goes to the right of its point unless it would run off the map. About 7.8px per character.
  const labelAt = (x: number, words: string) => {
    const left = x + 12 + words.length * 7.8 > width;
    return { x: left ? x - 12 : x + 12, textAnchor: left ? ("end" as const) : ("start" as const) };
  };

  const map = (
    <div ref={frame} className="relative overflow-hidden rounded-xl border border-line bg-bone">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={`block max-w-full select-none ${single ? "" : "cursor-grab active:cursor-grabbing"}`}
        // Until you zoom in, a finger still scrolls the page; once zoomed, it moves the map.
        style={{ touchAction: !single && zoom > 1 ? "none" : "pan-y" }}
        onPointerDown={single ? undefined : (e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; dragged.current = false; }}
        onPointerMove={single ? undefined : (e) => {
          const d = drag.current;
          if (!d || (e.pointerType === "touch" && zoom <= 1) || (e.pointerType === "mouse" && !(e.buttons & 1))) return;
          const dx = e.clientX - d.x, dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 5) return;
          // Captured only once it's a real drag, so a plain click still reaches the shape under it.
          if (!d.moved) { d.moved = true; dragged.current = true; e.currentTarget.setPointerCapture(e.pointerId); }
          d.x = e.clientX; d.y = e.clientY;
          setPan((p) => ({ east: p.east - dx / scale, north: p.north + dy / scale }));
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        role="img" aria-label={single ? `Map: ${businesses[0]?.name} and Market Square. North is at the top.` : `Map of ${shown.length} places in Fergie. North is at the top. The list gives each place's direction.`}>
        {tiles.map((t) => (
          <image key={`${attempt}-${t.key}`} href={t.url} x={t.x} y={t.y} width={t.size + 0.5} height={t.size + 0.5} opacity="0.82"
            onError={() => setFailed(true)} style={{ pointerEvents: "none" }} />
        ))}
        {/* Rings show how far things are from the middle of town. */}
        {[500, 1000, 2000].map((r) => {
          const c = at({ east: 0, north: 0 });
          return <circle key={r} cx={c.x} cy={c.y} r={r * scale} fill="none" stroke="#55544f" strokeOpacity={0.5} strokeDasharray="3 5" />;
        })}
        {/* A narrow map has room for Market Square only. */}
        {places.filter((p) => p.id === "market-square" || (p.landmark && closeUp && !narrow)).map((p) => {
          const c = at(metres(p.geo));
          if (!onScreen(c)) return null;
          const main = p.id === "market-square";
          return (
            <g key={p.id}>
              <path transform={`translate(${c.x} ${c.y})`} d={main ? "M0-10 3-3 10-3 4 2 6 9 0 5-6 9-4 2-10-3-3-3Z" : "M-4-4 4 4M-4 4 4-4"} fill={main ? "#111111" : "none"} stroke="#111111" strokeWidth="1.5" />
              {/* In the whole-town view the star is enough; its name would collide with the area names. */}
              {(!main || closeUp) && <text {...labelAt(c.x, p.name)} y={c.y + (main ? 22 : 4)} fontSize="12" fontWeight={main ? 600 : 400} fill="#2f3437" style={text}>{p.name}</text>}
            </g>
          );
        })}
        {drawn.map((b) => {
          const c = at(metres(b.geo!));
          if (!onScreen(c)) return null;
          const g = groupOf(b.category);
          const big = b.id === selected || b.id === hover;
          return (
            // The list beside the map is the keyboard and screen-reader way to choose a place.
            <g key={b.id} data-place={b.id} transform={`translate(${c.x} ${c.y})`} className={single ? "" : "cursor-pointer"}
              onClick={single ? undefined : () => { if (!dragged.current) { setSelected(b.id); setListPage(null); } }} onPointerEnter={() => setHover(b.id)} onPointerLeave={() => setHover(null)}>
              <circle r="12" fill="transparent" />
              {b.id === selected && <circle r="15" fill="none" stroke="#111111" strokeWidth="2" />}
              <path d={shapePath(g.shape, big ? 9 : 6.5)} fill={g.colour} stroke="#ffffff" strokeWidth="1.5" opacity={b.status === "closed" ? 0.35 : 1} />
            </g>
          );
        })}
        {areaLabels.map((a) => (
          // A shortcut for the mouse; the area buttons above do the same from the keyboard.
          <text key={a.id} data-area={a.id} x={a.x} y={a.y} textAnchor="middle" fontSize="13" fontWeight="600" fill="#2f3437" style={text}
            className="cursor-pointer underline" onClick={() => { if (dragged.current) return; setArea(a.id); setZoom(1); choose(null); setListPage(null); }}>{a.name}</text>
        ))}
        {/* The star is drawn again over the shapes, so the middle of town can always be found. */}
        {!closeUp && !single && (() => { const c = at({ east: 0, north: 0 }); return <path transform={`translate(${c.x} ${c.y})`} d="M0-11 3.3-3.3 11-3.3 4.4 2.2 6.6 9.9 0 5.5-6.6 9.9-4.4 2.2-11-3.3-3.3-3.3Z" fill="#111111" stroke="#ffffff" strokeWidth="1.5" pointerEvents="none" />; })()}
        {labelled.map((b) => {
          const c = at(metres(b.geo!));
          return <text key={b.id} {...labelAt(c.x, b.name)} y={c.y - 18} fontSize="14" fontWeight="600" fill="#111111" style={text} pointerEvents="none">{b.name}</text>;
        })}
        <g transform={`translate(${width - 26} 30)`} aria-hidden="true">
          <path d="M0-16 7 6 0 1-7 6Z" fill="#111111" />
          <text y="20" textAnchor="middle" fontSize="13" fontWeight="700" fill="#111111" style={text}>N</text>
        </g>
        <g transform={`translate(14 ${height - (narrow ? 32 : 16)})`} aria-hidden="true">
          <path d={`M0-5V0H${barMetres * scale}V-5`} fill="none" stroke="#111111" strokeWidth="1.5" />
          <text x={barMetres * scale + 8} fontSize="12" fill="#2f3437" style={text}>{barMetres < 1000 ? `${barMetres} m` : `${barMetres / 1000} km`}</text>
        </g>
      </svg>
      {!single && (
        <div className="absolute left-2 top-2 flex gap-1">
          <button type="button" className="chip !min-w-10 justify-center text-lg" aria-label="Zoom in" disabled={zoom >= 8} onClick={() => setZoom((z) => z * 1.6)}>+</button>
          <button type="button" className="chip !min-w-10 justify-center text-lg" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => { const next = Math.max(1, zoom / 1.6); setZoom(next); if (next === 1) setPan({ east: 0, north: 0 }); }}>−</button>
          {(pan.east !== 0 || pan.north !== 0 || zoom > 1) && <button type="button" className="chip" onClick={() => { setZoom(1); setPan({ east: 0, north: 0 }); }}>Reset view</button>}
        </div>
      )}
      <p className="absolute bottom-1 right-1 rounded bg-surface/90 px-1.5 py-0.5 text-[0.7rem] leading-tight text-ink">
        <a href="https://www.openstreetmap.org/copyright" rel="noopener" className="underline">© OpenStreetMap contributors</a>
      </p>
    </div>
  );
  // Above the map, so it's read before the map is.
  const notice = (
    <div className="space-y-2">
      <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm text-yellow-ink">
        <strong>Fergie is a fictional town.</strong> Its places are made up and shown on a real map of the area for illustration. Don&apos;t use this map to visit them: the streets may not match their addresses.
      </p>
      <div role="status">
        {failed && (
          <p className="empty flex flex-wrap items-center gap-3 !p-3 text-sm">
            Some of the street map didn&apos;t load. Places are still in their positions.
            <button type="button" className="chip" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>Try again</button>
          </p>
        )}
      </div>
    </div>
  );
  const note = <p className="meta">★ is Market Square. North is at the top. Dashed rings are 500 m, 1 km and 2 km from the square. Faded shapes are permanently closed. Distances are straight lines, not walking routes.{!single && " Drag to move the map. Where shapes crowd together, choose an area name to look closer."}</p>;
  if (single) return <div className="space-y-2">{notice}{map}{note}</div>;

  return (
    <section aria-label="Town map" className="space-y-4">
      <div role="group" aria-label="Show or hide kinds of place" className="flex flex-wrap gap-2">
        {GROUPS.map((g) => {
          const count = placed.filter((b) => groupOf(b.category).id === g.id).length;
          const on = !hidden.includes(g.id);
          return (
            <button key={g.id} type="button" aria-pressed={on} disabled={!count} className={`chip ${on ? "" : "opacity-45"}`}
              onClick={() => { setHidden(on ? [...hidden, g.id] : hidden.filter((x) => x !== g.id)); setListPage(null); }}>
              <Marker category={g.categories[0]} size={5.5} /><span className={on ? "" : "line-through"}>{g.label}</span><span className="text-muted">{count}</span>
            </button>
          );
        })}
      </div>
      {notice}
      <div role="group" aria-label="Choose a part of town" className="flex flex-wrap gap-2">
        {AREAS.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={area === id} className={`chip ${area === id ? "chip-on" : ""}`}
            onClick={() => { setArea(id); setZoom(1); choose(null); setListPage(null); }}>{name}</button>
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-3">
          {map}
          <div aria-live="polite">
            {chosen ? (
              <div className="card flex flex-wrap items-center justify-between gap-3 !p-4">
                <div className="flex min-w-0 items-start gap-2">
                  <Marker category={chosen.category} />
                  <div>
                    <p className="card-title">{chosen.name}</p>
                    <p className="text-sm">{fromSquare(chosen.geo!)}</p>
                    <p className="meta capitalize">{[chosen.subcategory, chosen.address?.street, chosen.status === "closed" ? "permanently closed" : chosen.open_now ? "open now" : chosen.open_now === false ? "closed now" : null].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
                <Link href={`/businesses/${chosen.id}`} className="btn btn-primary">Open business page</Link>
              </div>
            ) : <p className="empty !p-4 text-sm">Choose a shape on the map, or a name in the list, to see where it is.</p>}
          </div>
          {note}
        </div>
        <div className="card !p-0">
          <p className="border-b border-line px-4 py-3 text-sm font-medium text-ink">
            {nearestFirst.length} {nearestFirst.length === 1 ? "place" : "places"}{area ? ` in ${areaName(area)}` : ""}, nearest to Market Square first
          </p>
          <ul className="relative divide-y divide-line">
            {listed.map((b) => (
              <li key={b.id}>
                <button type="button" aria-pressed={selected === b.id} onClick={() => { setListPage(listAt); choose(b.id); }}
                  onPointerEnter={() => setHover(b.id)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(b.id)} onBlur={() => setHover(null)}
                  className={`flex w-full items-start gap-2 px-3 py-2 text-left ${selected === b.id ? "bg-bone" : "hover:bg-bone"}`}>
                  <Marker category={b.category} size={5.5} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{b.name}</span>
                    <span className="meta block">{fromSquare(b.geo!)}<span className="sr-only">. {groupOf(b.category).label}</span></span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!nearestFirst.length && <p className="px-4 py-3 text-sm text-muted">Nothing to show. Turn a kind of place back on.</p>}
          {listPages > 1 && (
            <div className="border-t border-line p-2">
              <Pagination compact label="Pages of the places list" page={listAt} last={listPages} onPage={setListPage} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

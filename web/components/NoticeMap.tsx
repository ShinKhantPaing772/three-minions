"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { dateTime } from "@/lib/format";
import { MARKET_SQUARE, metres } from "@/lib/geo";
import { noticeTitle } from "@/lib/notices";
import { tilesFor } from "@/lib/tiles";
import type { Notice } from "@/lib/types";

type Pt = { east: number; north: number };
export type Phase = "live" | "upcoming" | "earlier";
export type MapNotice = Notice & { phase: Phase };

const COLOUR = { high: "#b42318", live: "#b54708", upcoming: "#1d5fa8", earlier: "#6b6a65" };
const colourOf = (n: MapNotice) => (n.phase === "live" ? (n.severity === "high" ? COLOUR.high : COLOUR.live) : COLOUR[n.phase]);
const PHASE: Record<Phase, string> = { live: "In effect", upcoming: "Coming up", earlier: "Earlier" };
const text = { paintOrder: "stroke" as const, stroke: "#fbfbfa", strokeWidth: 4, strokeLinejoin: "round" as const };

/** A warning sign: a triangle with "!" inside. Shape and words say the same thing as the colour. */
function Sign({ colour, size = 9, faded }: { colour: string; size?: number; faded?: boolean }) {
  return (
    <g opacity={faded ? 0.75 : 1}>
      <path d={`M0 ${-size * 1.25}L${size * 1.15} ${size * 0.8}H${-size * 1.15}Z`} fill={colour} stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
      <path d={`M0 ${-size * 0.55}V${size * 0.15}`} stroke="#ffffff" strokeWidth={size * 0.22} strokeLinecap="round" />
      <circle cy={size * 0.5} r={size * 0.12} fill="#ffffff" />
    </g>
  );
}

export function NoticeKey() {
  return (
    <svg width="18" height="16" viewBox="-9 -11 18 18" aria-hidden="true" className="inline-block shrink-0 align-[-2px]">
      <Sign colour={COLOUR.live} size={6.5} />
    </svg>
  );
}

/**
 * Town notices on an OpenStreetMap background, north at the top. A notice names a street, not a
 * point, so each sign sits at the middle of the places on that street (or of its neighbourhood).
 * `single` shows one notice, for its own page.
 */
export function NoticeMap({ notices, focus, single }: { notices: MapNotice[]; focus?: string; single?: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [measured, setMeasured] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<string | null>(focus ?? null);
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => { setWidth(Math.max(240, entry.contentRect.width)); setMeasured(true); });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const placed = notices.filter((n) => n.location);
  const unplaced = notices.filter((n) => !n.location);
  const narrow = width < 420;
  const height = Math.round(width * (single ? (narrow ? 0.8 : 0.5) : narrow ? 1 : 0.62));

  const fit: Pt[] = placed.map((n) => metres(n.location!));
  fit.push(metres(MARKET_SQUARE));
  const easts = fit.map((p) => p.east), norths = fit.map((p) => p.north);
  const spanE = Math.max(single ? 900 : 600, Math.max(...easts) - Math.min(...easts));
  const spanN = Math.max(single ? 700 : 500, Math.max(...norths) - Math.min(...norths));
  const scale = Math.min((width - 80) / spanE, (height - 80) / spanN) * zoom;
  const chosen = placed.find((n) => n.id === selected) ?? null;
  const centre: Pt = zoom > 1 && chosen ? metres(chosen.location!)
    : { east: (Math.max(...easts) + Math.min(...easts)) / 2, north: (Math.max(...norths) + Math.min(...norths)) / 2 };
  const tiles = measured ? tilesFor(centre, scale, width, height) : [];
  const at = (p: Pt) => ({ x: width / 2 + (p.east - centre.east) * scale, y: height / 2 - (p.north - centre.north) * scale });

  // Several notices often name the same street. Those share a point, so they're spread in a small ring.
  const groups = new Map<string, MapNotice[]>();
  for (const n of placed) {
    const key = `${n.location!.lat.toFixed(5)},${n.location!.lon.toFixed(5)}`;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  const spots = [...groups.values()].flatMap((group) => group.map((n, i) => {
    const c = at(metres(n.location!));
    if (group.length === 1) return { n, ...c };
    const angle = (i / group.length) * Math.PI * 2 - Math.PI / 2, r = 11 + group.length * 1.5;
    return { n, x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r };
  }));
  // Earlier notices first, live ones on top, then the chosen and pointed-at one above all.
  const rank = (n: MapNotice) => (n.id === selected || n.id === hover ? 4 : n.phase === "live" ? (n.severity === "high" ? 3 : 2) : n.phase === "upcoming" ? 1 : 0);
  const drawn = [...spots].sort((a, b) => rank(a.n) - rank(b.n));
  const label = spots.find((s) => s.n.id === (hover ?? selected));
  const square = at(metres(MARKET_SQUARE));
  const barMetres = [2000, 1000, 500, 200, 100, 50].find((m) => m * scale <= width * 0.28) ?? 50;
  const liveCount = placed.filter((n) => n.phase === "live").length;
  const soonCount = placed.filter((n) => n.phase === "upcoming").length;

  return (
    <section aria-label={single ? "Where this notice is" : "Map of town notices"} className="space-y-3">
      <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm text-yellow-ink">
        <strong>Fergie is a fictional town</strong>, shown on a real map for illustration. Each sign marks the middle of the street the notice names, not an exact spot.
      </p>
      <div ref={frame} className="relative overflow-hidden rounded-xl border border-line bg-bone">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block max-w-full select-none"
          role="img" aria-label={single && chosen ? `Map: ${noticeTitle(chosen)}, near the middle of ${chosen.street ?? "its neighbourhood"}. North is at the top.`
            : `Map of ${placed.length} town notices: ${liveCount} in effect now, ${soonCount} coming up. North is at the top. The lists below give each notice.`}>
          {tiles.map((t) => (
            <image key={`${attempt}-${t.key}`} href={t.url} x={t.x} y={t.y} width={t.size + 0.5} height={t.size + 0.5} opacity="0.8"
              onError={() => setFailed(true)} style={{ pointerEvents: "none" }} />
          ))}
          <path transform={`translate(${square.x} ${square.y})`} d="M0-10 3-3 10-3 4 2 6 9 0 5-6 9-4 2-10-3-3-3Z" fill="#111111" stroke="#ffffff" strokeWidth="1.2" pointerEvents="none" />
          <text x={square.x + 13} y={square.y + 4} fontSize="12" fontWeight="600" fill="#2f3437" style={text} pointerEvents="none">Market Square</text>
          {drawn.map(({ n, x, y }) => {
            const big = n.id === selected || n.id === hover;
            return (
              <g key={n.id} data-notice={n.id} transform={`translate(${x} ${y})`} className={single ? "" : "cursor-pointer"}
                onClick={single ? undefined : () => setSelected(n.id)} onPointerEnter={() => setHover(n.id)} onPointerLeave={() => setHover(null)}>
                <circle r="14" fill="transparent" />
                {n.id === selected && <circle r="17" fill="none" stroke="#111111" strokeWidth="2" />}
                <Sign colour={colourOf(n)} size={big ? 11 : 8.5} faded={n.phase === "earlier" && !big} />
              </g>
            );
          })}
          {/* On a notice's own page the heading already names it. Elsewhere the name stays inside the map: about 7.4px a character. */}
          {label && !single && (() => {
            const words = noticeTitle(label.n);
            const long = words.length * 7.4;
            const right = label.x + 16 + long <= width, left = label.x - 16 - long >= 0;
            const x = right ? label.x + 16 : left ? label.x - 16 : Math.min(width - long / 2 - 4, Math.max(long / 2 + 4, label.x));
            return <text x={x} y={label.y - (right || left ? 14 : 22)} textAnchor={right ? "start" : left ? "end" : "middle"} fontSize="13" fontWeight="600" fill="#111111" style={text} pointerEvents="none">{words}</text>;
          })()}
          <g transform={`translate(${width - 26} 30)`} aria-hidden="true">
            <path d="M0-16 7 6 0 1-7 6Z" fill="#111111" />
            <text y="20" textAnchor="middle" fontSize="13" fontWeight="700" fill="#111111" style={text}>N</text>
          </g>
          <g transform={`translate(14 ${height - (narrow ? 32 : 16)})`} aria-hidden="true">
            <path d={`M0-5V0H${barMetres * scale}V-5`} fill="none" stroke="#111111" strokeWidth="1.5" />
            <text x={barMetres * scale + 8} fontSize="12" fill="#2f3437" style={text}>{barMetres < 1000 ? `${barMetres} m` : `${barMetres / 1000} km`}</text>
          </g>
        </svg>
        <div className="absolute left-2 top-2 flex gap-1">
          <button type="button" className="chip !min-w-10 justify-center text-lg" aria-label="Zoom in" disabled={zoom >= 8} onClick={() => setZoom((z) => z * 1.6)}>+</button>
          <button type="button" className="chip !min-w-10 justify-center text-lg" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z / 1.6))}>−</button>
        </div>
        <p className="absolute bottom-1 right-1 rounded bg-surface/90 px-1.5 py-0.5 text-[0.7rem] leading-tight text-ink">
          <a href="https://www.openstreetmap.org/copyright" rel="noopener" className="underline">© OpenStreetMap contributors</a>
        </p>
      </div>
      <div role="status">
        {failed && (
          <p className="empty flex flex-wrap items-center gap-3 !p-3 text-sm">
            Some of the street map didn&apos;t load. The signs are still in place.
            <button type="button" className="chip" onClick={() => { setFailed(false); setAttempt((a) => a + 1); }}>Try again</button>
          </p>
        )}
      </div>
      {!single && (
        <>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Key">
            <li className="flex items-center gap-1.5"><svg width="18" height="16" viewBox="-9 -11 18 18" aria-hidden="true"><Sign colour={COLOUR.high} size={6.5} /></svg>In effect, high severity</li>
            <li className="flex items-center gap-1.5"><svg width="18" height="16" viewBox="-9 -11 18 18" aria-hidden="true"><Sign colour={COLOUR.live} size={6.5} /></svg>In effect</li>
            <li className="flex items-center gap-1.5"><svg width="18" height="16" viewBox="-9 -11 18 18" aria-hidden="true"><Sign colour={COLOUR.upcoming} size={6.5} /></svg>Coming up</li>
            <li className="flex items-center gap-1.5"><svg width="18" height="16" viewBox="-9 -11 18 18" aria-hidden="true"><Sign colour={COLOUR.earlier} size={6.5} faded /></svg>Earlier (ended or resolved)</li>
          </ul>
          <div aria-live="polite">
            {chosen ? (
              <div className="card flex flex-wrap items-center justify-between gap-3 !p-4">
                <div className="min-w-0 space-y-1">
                  <p className="card-title">{noticeTitle(chosen)}</p>
                  <p className="line-clamp-2 text-sm">{chosen.text}</p>
                  <p className="meta">{PHASE[chosen.phase]} · {chosen.phase === "upcoming" && chosen.starts ? `starts ${dateTime(chosen.starts)}` : `issued ${dateTime(chosen.issued)}`}{chosen.location?.basis === "neighbourhood" ? " · placed in its neighbourhood" : ""}</p>
                </div>
                <Link href={`/notices/${chosen.id}`} className="btn btn-primary">Open notice</Link>
              </div>
            ) : <p className="empty !p-4 text-sm">Choose a sign on the map, or a notice in the lists below, to see it here.</p>}
          </div>
          {unplaced.length > 0 && <p className="meta">{unplaced.length} {unplaced.length === 1 ? "notice names" : "notices name"} no street or neighbourhood we can place, so {unplaced.length === 1 ? "it isn't" : "they aren't"} on the map.</p>}
        </>
      )}
    </section>
  );
}

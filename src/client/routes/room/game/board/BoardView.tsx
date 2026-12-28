import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameView } from '@shared/engine';
import { GUILDS, type TerrainType } from '@shared/types';
import { GUILD_COLOR } from '@client/lib/resources';
import { HarborBadge } from './HarborBadge';
import { FOG_GRAD, TERRAIN_GRAD, TerrainArt } from './TerrainArt';

const S = 60; // pixels per hex-size unit

const pips = (n: number) => 6 - Math.abs(7 - n);

export interface Highlights {
  vertices?: number[];
  edges?: number[];
  tiles?: number[];
}

export function BoardView(props: {
  view: GameView;
  highlights: Highlights;
  onVertex?: (v: number) => void;
  onEdge?: (e: number) => void;
  onTile?: (t: number) => void;
  /** Frontier: tap one of your wardens to pick it. */
  onWarden?: (v: number) => void;
  tappableWardens?: number[];
  selectedWarden?: number | null;
  /** An opening Village you tapped once: shown see-through until you tap it again. */
  preview?: { vertex: number; color: string } | null;
}) {
  const { view, highlights } = props;
  const { board } = view;
  const colorOf = useMemo(() => Object.fromEntries(view.players.map((p) => [p.id, p.color])), [view.players]);

  const box = useMemo(() => {
    const xs = board.vertices.map((v) => v.x);
    const ys = board.vertices.map((v) => v.y);
    const m = 1.05;
    const minX = (Math.min(...xs) - m) * S;
    const minY = (Math.min(...ys) - m) * S;
    return `${minX} ${minY} ${(Math.max(...xs) - Math.min(...xs) + 2 * m) * S} ${(Math.max(...ys) - Math.min(...ys) + 2 * m) * S}`;
  }, [board]);

  // Hexagon outline scaled around the tile centre, used for the coastline layers.
  const hexAt = (t: (typeof board.tiles)[number], k: number) =>
    t.vertices.map((v) => `${(t.x + (board.vertices[v].x - t.x) * k) * S},${(t.y + (board.vertices[v].y - t.y) * k) * S}`).join(' ');

  // Fog maps: hidden tiles, and the ones a road has just uncovered (they get a short reveal animation).
  const fog = useMemo(() => new Set(view.fog ?? []), [view.fog]);
  const uncovered = useUncovered(fog);

  const hv = new Set(highlights.vertices ?? []);
  const he = new Set(highlights.edges ?? []);
  const ht = new Set(highlights.tiles ?? []);
  const tw = new Set(props.tappableWardens ?? []);
  const f = view.frontier;
  const capitalAt = (v: number) => GUILDS.find((g) => f?.capitals[g]?.vertex === v);

  return (
    <svg className="board" viewBox={box} preserveAspectRatio="xMidYMid meet">
      <defs>
        {(Object.entries({ ...TERRAIN_GRAD, fog: FOG_GRAD }) as [TerrainType | 'fog', [string, string]][]).map(([t, [from, to]]) => (
          <linearGradient key={t} id={`g-${t}`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        ))}
        <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0f172a" floodOpacity="0.38" />
        </filter>
        {/* clear "glass" bubble for places you can tap: see-through middle, bright rim */}
        <radialGradient id="glass" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.04" />
          <stop offset="0.7" stopColor="#ffffff" stopOpacity="0.14" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.5" />
        </radialGradient>
        <filter id="tile-shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="4" stdDeviation="3.5" floodColor="#0f172a" floodOpacity="0.35" />
        </filter>
        <filter id="island-shadow" x="-10%" y="-10%" width="120%" height="125%">
          <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#062c3b" floodOpacity="0.45" />
        </filter>
      </defs>

      {/* coastline: shallow water, then beach */}
      <g className="coast">
        <g filter="url(#island-shadow)">
          {board.tiles.map((t) => (
            <polygon key={`s${t.id}`} points={hexAt(t, 1.16)} fill="#f3e6c8" stroke="#f3e6c8" strokeWidth={10} strokeLinejoin="round" />
          ))}
        </g>
      </g>

      {/* harbors (under the tiles so piers come from the shore) */}
      {board.harbors.map((h) => {
        const e = board.edges[h.edge];
        const a = board.vertices[e.a];
        const b = board.vertices[e.b];
        const tile = board.tiles[e.tiles[0]];
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const dx = mx - tile.x;
        const dy = my - tile.y;
        const len = Math.hypot(dx, dy);
        const hx = (mx + (dx / len) * 0.72) * S;
        const hy = (my + (dy / len) * 0.72) * S;
        return (
          <g key={h.id} className="harbor">
            <line x1={a.x * S} y1={a.y * S} x2={hx} y2={hy} className="pier" />
            <line x1={b.x * S} y1={b.y * S} x2={hx} y2={hy} className="pier" />
            <g transform={`translate(${hx},${hy})`} filter="url(#shadow)">
              <HarborBadge resource={h.resource} />
            </g>
          </g>
        );
      })}

      {/* tiles */}
      {board.tiles.map((t) => {
        const pts = hexAt(t, 1);
        const clickable = ht.has(t.id);
        const fogged = fog.has(t.id);
        const terrain = fogged ? 'fog' : t.terrain;
        const hot = t.number === 6 || t.number === 8;
        const cx = t.x * S;
        const cy = t.y * S;
        return (
          <g
            key={t.id}
            data-tile={t.id}
            className={['tile', clickable && 'clickable', fogged && 'fogged', uncovered.has(t.id) && 'uncovered'].filter(Boolean).join(' ')}
            onClick={clickable ? () => props.onTile?.(t.id) : undefined}
          >
            <polygon points={pts} fill={`url(#g-${terrain})`} stroke="#ffffff" strokeOpacity={0.9} strokeWidth={3} strokeLinejoin="round" filter="url(#tile-shadow)" />
            <g transform={`translate(${cx},${cy - (t.number !== null ? 26 : 4)}) scale(${t.number !== null ? 1 : 1.35})`} className="art">
              <TerrainArt terrain={terrain} />
            </g>
            {t.number !== null && (
              <g filter="url(#shadow)">
                {/* Number card: big bold number with dots for how often it rolls. */}
                <rect x={cx - 21} y={cy - 6} width={42} height={42} rx={10} fill="#ffffff" stroke={hot ? '#dc2626' : '#cbd5e1'} strokeWidth={hot ? 2.5 : 1.2} />
                <text x={cx} y={cy + 23} className={`token ${hot ? 'hot' : ''}`}>
                  {t.number}
                </text>
                {Array.from({ length: pips(t.number) }, (_, i) => (
                  <circle key={i} cx={cx + (i - (pips(t.number!) - 1) / 2) * 5} cy={cy + 30} r={1.9} className={`pip ${hot ? 'hot' : ''}`} />
                ))}
              </g>
            )}
            {view.raiderTile === t.id && (
              <g transform={`translate(${cx + (t.number !== null ? 32 : 0)},${cy + (t.number !== null ? 4 : 14)})`} filter="url(#shadow)">
                <g className="raider">
                <ellipse cx={0} cy={13} rx={10} ry={3.5} fill="#000" opacity={0.3} />
                <path d="M-9,13 Q-10,-2 -6,-8 Q0,-16 6,-8 Q10,-2 9,13 Z" fill="#2b2233" stroke="#120d17" strokeWidth={1.2} />
                <circle cx={0} cy={-10} r={6.5} fill="#2b2233" stroke="#120d17" strokeWidth={1.2} />
                <circle cx={-2.2} cy={-10.5} r={1.1} fill="#ffcf4a" />
                <circle cx={2.2} cy={-10.5} r={1.1} fill="#ffcf4a" />
                </g>
              </g>
            )}
            {view.frontier?.trader?.tile === t.id && (
              <g transform={`translate(${cx - (t.number !== null ? 34 : 0)},${cy + (t.number !== null ? 6 : 14)})`} filter="url(#shadow)" className="trader-piece">
                {/* The Trader: a little market stall in its owner's colour. */}
                <path d="M-11,-2 L0,-12 L11,-2 Z" fill={view.players.find((p) => p.id === view.frontier!.trader!.owner)?.color ?? '#999'} stroke="#0f172a" strokeWidth={1.2} strokeLinejoin="round" />
                <rect x={-8} y={-2} width={16} height={12} rx={1.5} fill="#fff7ed" stroke="#0f172a" strokeWidth={1.2} />
                <rect x={-3} y={3} width={6} height={7} fill="#c98a14" />
              </g>
            )}
            {clickable && (
              <g className="tile-bubble">
                <circle cx={cx} cy={cy} r={S * 0.72} className="bubble big" />
                <ellipse cx={cx - S * 0.28} cy={cy - S * 0.36} rx={S * 0.16} ry={S * 0.07} transform={`rotate(-35 ${cx - S * 0.28} ${cy - S * 0.36})`} className="glint" />
              </g>
            )}
          </g>
        );
      })}

      {/* roads */}
      {board.edges.map((e) => {
        const owner = view.roads[e.id];
        const a = board.vertices[e.a];
        const b = board.vertices[e.b];
        const x1 = a.x * S + (b.x - a.x) * S * 0.17;
        const y1 = a.y * S + (b.y - a.y) * S * 0.17;
        const x2 = b.x * S - (b.x - a.x) * S * 0.17;
        const y2 = b.y * S - (b.y - a.y) * S * 0.17;
        if (owner && he.has(e.id))
          // A built road that a card can remove (Envoy): draw it with a tap ring.
          return (
            <g key={e.id} data-edge={e.id} className="spot" onClick={() => props.onEdge?.(e.id)}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1d1a14" strokeWidth={11} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colorOf[owner]} strokeWidth={7.5} strokeLinecap="round" />
              <line x1={a.x * S} y1={a.y * S} x2={b.x * S} y2={b.y * S} stroke="transparent" strokeWidth={22} />
              <circle cx={(a.x + b.x) * S / 2} cy={(a.y + b.y) * S / 2} r={12} className="bubble edge-bubble" />
            </g>
          );
        if (owner)
          return (
            // No SVG filter here: a vertical road has a zero-width bounding box, and a filter sized from that box
            // hides the road completely. The drop shadow is drawn as its own offset line instead.
            <g key={e.id} data-edge={e.id}>
              <line x1={x1} y1={y1 + 2.5} x2={x2} y2={y2 + 2.5} stroke="#000" strokeOpacity={0.35} strokeWidth={12} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1d1a14" strokeWidth={11} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colorOf[owner]} strokeWidth={7.5} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeOpacity={0.35} strokeWidth={2} strokeLinecap="round" transform="translate(0,-1.5)" />
            </g>
          );
        if (he.has(e.id))
          return (
            <g key={e.id} className="spot" onClick={() => props.onEdge?.(e.id)}>
              <line x1={a.x * S} y1={a.y * S} x2={b.x * S} y2={b.y * S} stroke="transparent" strokeWidth={22} />
              <circle cx={(a.x + b.x) * S / 2} cy={(a.y + b.y) * S / 2} r={12} className="bubble edge-bubble" />
            </g>
          );
        return null;
      })}

      {/* buildings and spots */}
      {board.vertices.map((v) => {
        const b = view.buildings[v.id];
        const x = v.x * S;
        const y = v.y * S;
        if (b) {
          const fill = colorOf[b.owner];
          const isTarget = hv.has(v.id);
          const village = (
            <g filter="url(#shadow)">
              <path d="M-11,10 L-11,-2 L0,-13 L11,-2 L11,10 Z" fill={fill} stroke="#1d1a14" strokeWidth={2.2} strokeLinejoin="round" />
              <path d="M0,-13 L11,-2 L11,10 L3,10 L3,-5 Z" fill="#000" opacity={0.18} />
              <rect x={-3} y={2} width={6} height={8} fill="#1d1a14" opacity={0.55} />
            </g>
          );
          const capital = capitalAt(v.id);
          const shape =
            b.kind === 'ruined' ? (
              // A town the raiders burned: a village with a broken roof, until it is rebuilt.
              <g opacity={0.8}>
                {village}
                <path d="M-6,-8 L-1,-3 L-4,1 L2,6" fill="none" stroke="#1d1a14" strokeWidth={2} strokeLinecap="round" />
              </g>
            ) : b.kind === 'village' ? (
              village
            ) : (
              <g filter="url(#shadow)">
                <path d="M-16,12 L-16,-3 L-8,-13 L0,-3 L0,-7 L16,-7 L16,12 Z" fill={fill} stroke="#1d1a14" strokeWidth={2.2} strokeLinejoin="round" />
                <path d="M0,-7 L16,-7 L16,12 L0,12 Z" fill="#000" opacity={0.16} />
                <path d="M2,-7 L9,-17 L16,-7" fill={fill} stroke="#1d1a14" strokeWidth={2.2} strokeLinejoin="round" />
                <rect x={-11} y={2} width={5} height={10} fill="#1d1a14" opacity={0.55} />
                <rect x={5} y={-1} width={6} height={5} fill="#fff6c8" opacity={0.85} />
              </g>
            );
          return (
            <g key={v.id} data-vertex={v.id} className={isTarget ? 'spot' : undefined} onClick={isTarget ? () => props.onVertex?.(v.id) : undefined}>
              <g transform={`translate(${x},${y})`}>
                {f?.ramparts[v.id] && (
                  <g className="rampart" filter="url(#shadow)">
                    <rect x={-21} y={6} width={42} height={10} rx={2.5} fill="#b8bfca" stroke="#1d1a14" strokeWidth={2} />
                    <path d="M-14,6 V11 M-5,11 V16 M4,6 V11 M13,11 V16 M-21,11 H21" stroke="#6b7280" strokeWidth={1.2} />
                  </g>
                )}
                {/* A Capital glows in its guild's colour: green Learning, gold Commerce, blue Order. */}
                {capital && <circle r={23} className="capital-halo" style={{ '--gc': GUILD_COLOR[capital] } as React.CSSProperties} />}
                <g className="piece">{shape}</g>
                {capital && (
                  <g className="capital" transform="translate(0,-25)" filter="url(#shadow)" data-guild={capital}>
                    <path d="M-12,5 L-12,-6 L-6,-1 L0,-10 L6,-1 L12,-6 L12,5 Z" fill={GUILD_COLOR[capital]} stroke="#1d1a14" strokeWidth={1.8} strokeLinejoin="round" />
                    <path d="M-12,5 L12,5" stroke="#fff" strokeOpacity={0.5} strokeWidth={1.5} transform="translate(0,-2.5)" />
                    <circle cx={0} cy={-0.5} r={2.8} fill="#fff" stroke="#1d1a14" strokeWidth={1} />
                  </g>
                )}
              </g>
              {isTarget && <circle cx={x} cy={y} r={20} className="bubble ring" />}
            </g>
          );
        }
        if (hv.has(v.id))
          return (
            <g key={v.id} data-spot={v.id} className="spot" onClick={() => props.onVertex?.(v.id)}>
              {/* A finger is wider than the bubble. With no road spots in between there is room for a bigger target. */}
              <circle cx={x} cy={y} r={he.size ? 16 : 27} fill="transparent" />
              <circle cx={x} cy={y} r={props.preview?.vertex === v.id ? 24 : 16} className="bubble" />
              {props.preview?.vertex === v.id && (
                <path d="M-11,10 L-11,-2 L0,-13 L11,-2 L11,10 Z" transform={`translate(${x},${y})`} fill={props.preview.color} stroke="#1d1a14" strokeWidth={2.2} strokeLinejoin="round" opacity={0.8} />
              )}
            </g>
          );
        return null;
      })}

      {/* Frontier wardens: a shield in the owner's colour with one bar per rank; active ones glow gold. */}
      {f &&
        Object.entries(f.wardens).map(([key, w]) => {
          const id = Number(key);
          const vx = board.vertices[id];
          const target = hv.has(id);
          const tappable = tw.has(id);
          const onClick = target ? () => props.onVertex?.(id) : tappable ? () => props.onWarden?.(id) : undefined;
          return (
            <g
              key={`w${id}`}
              data-warden={id}
              className={`warden ${w.active ? 'active' : 'idle'} ${onClick ? 'spot' : ''} ${props.selectedWarden === id ? 'sel' : ''}`}
              transform={`translate(${vx.x * S},${vx.y * S})`}
              onClick={onClick}
            >
              {w.active && <circle r={17} className="warden-glow" />}
              <path
                d="M0,-14 L12,-9 L12,1 C12,9 6,13 0,16 C-6,13 -12,9 -12,1 L-12,-9 Z"
                fill={colorOf[w.owner]}
                stroke={w.active ? '#f59e0b' : '#1d1a14'}
                strokeWidth={w.active ? 3 : 2.2}
                strokeLinejoin="round"
                filter="url(#shadow)"
              />
              {Array.from({ length: w.rank }, (_, i) => (
                <path key={i} d={`M-6,${-6 + i * 6} L0,${-2 + i * 6} L6,${-6 + i * 6}`} fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" className="rank" />
              ))}
              {target && <circle r={20} className="bubble ring" />}
              {props.selectedWarden === id && <circle r={20} className="warden-sel" />}
            </g>
          );
        })}
    </svg>
  );
}

/** Tiles that were in fog on the last update and aren't any more. */
function useUncovered(fog: Set<number>) {
  const last = useRef(fog);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  useEffect(() => {
    const gone = [...last.current].filter((t) => !fog.has(t));
    last.current = fog;
    if (!gone.length) return;
    setFresh(new Set(gone));
    const id = setTimeout(() => setFresh(new Set()), 1200);
    return () => clearTimeout(id);
  }, [fog]);
  return fresh;
}

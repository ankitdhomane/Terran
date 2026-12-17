import { useMemo } from 'react';
import type { GameView } from '@shared/engine';
import type { TerrainType } from '@shared/types';
import { HarborBadge } from './HarborBadge';
import { TERRAIN_GRAD, TerrainArt } from './TerrainArt';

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

  // Points along part of a tile's outline, pulled slightly inside it. Tile corners run clockwise from the top.
  const bevel = (t: (typeof board.tiles)[number], corners: number[]) =>
    corners.map((i) => {
      const v = board.vertices[t.vertices[i]];
      return `${(t.x + (v.x - t.x) * 0.9) * S},${(t.y + (v.y - t.y) * 0.9) * S}`;
    }).join(' ');

  const hv = new Set(highlights.vertices ?? []);
  const he = new Set(highlights.edges ?? []);
  const ht = new Set(highlights.tiles ?? []);

  return (
    <svg className="board" viewBox={box} preserveAspectRatio="xMidYMid meet">
      <defs>
        {(Object.keys(TERRAIN_GRAD) as TerrainType[]).map((t) => (
          <linearGradient key={t} id={`g-${t}`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" stopColor={TERRAIN_GRAD[t][0]} />
            <stop offset="1" stopColor={TERRAIN_GRAD[t][1]} />
          </linearGradient>
        ))}
        <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0f172a" floodOpacity="0.38" />
        </filter>
        <filter id="tile-shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="4" stdDeviation="3.5" floodColor="#0f172a" floodOpacity="0.35" />
        </filter>
        <filter id="island-shadow" x="-10%" y="-10%" width="120%" height="125%">
          <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#062c3b" floodOpacity="0.45" />
        </filter>
      </defs>

      {/* coastline: shallow water, then beach */}
      <g className="coast">
        {board.tiles.map((t) => (
          <polygon key={`w${t.id}`} points={hexAt(t, 1.42)} fill="#3fb4dc" stroke="#3fb4dc" strokeWidth={14} strokeLinejoin="round" opacity={0.7} />
        ))}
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
        const hot = t.number === 6 || t.number === 8;
        const cx = t.x * S;
        const cy = t.y * S;
        return (
          <g key={t.id} data-tile={t.id} className={clickable ? 'tile clickable' : 'tile'} onClick={clickable ? () => props.onTile?.(t.id) : undefined}>
            <polygon points={pts} fill={`url(#g-${t.terrain})`} stroke="#ffffff" strokeOpacity={0.9} strokeWidth={3} strokeLinejoin="round" filter="url(#tile-shadow)" />
            {/* bevel: light along the top edges, shade along the bottom */}
            <polyline points={bevel(t, [3, 4, 5, 0])} fill="none" stroke="#ffffff" strokeOpacity={0.4} strokeWidth={3} strokeLinejoin="round" />
            <polyline points={bevel(t, [0, 1, 2, 3])} fill="none" stroke="#000000" strokeOpacity={0.13} strokeWidth={3} strokeLinejoin="round" />
            <g transform={`translate(${cx},${cy - (t.number !== null ? 26 : 4)}) scale(${t.number !== null ? 1 : 1.35})`} className="art">
              <TerrainArt terrain={t.terrain} />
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
            {clickable && <polygon points={pts} className="tile-hint" />}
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
          const shape =
            b.kind === 'village' ? (
              <g filter="url(#shadow)">
                <path d="M-11,10 L-11,-2 L0,-13 L11,-2 L11,10 Z" fill={fill} stroke="#1d1a14" strokeWidth={2.2} strokeLinejoin="round" />
                <path d="M0,-13 L11,-2 L11,10 L3,10 L3,-5 Z" fill="#000" opacity={0.18} />
                <rect x={-3} y={2} width={6} height={8} fill="#1d1a14" opacity={0.55} />
              </g>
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
                <g className="piece">{shape}</g>
              </g>
              {isTarget && <circle cx={x} cy={y} r={20} className="bubble ring" />}
            </g>
          );
        }
        if (hv.has(v.id))
          return (
            <g key={v.id} className="spot" onClick={() => props.onVertex?.(v.id)}>
              <circle cx={x} cy={y} r={16} className="bubble" />
            </g>
          );
        return null;
      })}
    </svg>
  );
}

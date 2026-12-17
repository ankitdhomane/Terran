import { useMemo } from 'react';
import type { GameView } from '../shared/engine';
import type { Resource, TerrainType } from '../shared/types';
import { RES_COLOR, RES_ICON } from './ui';

const S = 60; // pixels per hex-size unit

export const TERRAIN_COLOR: Record<TerrainType, string> = {
  forest: '#2f8a43',
  hills: '#cf6a3c',
  pasture: '#8fcf5c',
  field: '#e9bd3f',
  mountain: '#8b95a3',
  wasteland: '#dcc99a',
};

// Light and dark ends of each terrain's gradient.
const TERRAIN_GRAD: Record<TerrainType, [string, string]> = {
  forest: ['#46a85a', '#1f6a31'],
  hills: ['#e58758', '#a94a24'],
  pasture: ['#ace27a', '#6aaf3e'],
  field: ['#f7d566', '#d19e22'],
  mountain: ['#a9b2bd', '#6c7682'],
  wasteland: ['#efdfb4', '#c7ae78'],
};

const pips = (n: number) => 6 - Math.abs(7 - n);

export interface Highlights {
  vertices?: number[];
  edges?: number[];
  tiles?: number[];
}

/** Hand-drawn style terrain art, centred on (0,0), about 50px wide. */
function TerrainArt({ terrain }: { terrain: TerrainType }) {
  switch (terrain) {
    case 'forest':
      return (
        <g>
          {[
            [-17, 4, 0.8],
            [17, 4, 0.8],
            [0, 0, 1],
          ].map(([x, y, k], i) => (
            <g key={i} transform={`translate(${x},${y}) scale(${k})`}>
              <rect x={-2.5} y={8} width={5} height={7} fill="#6b4423" />
              <path d="M0,-20 L11,-4 L5,-4 L14,9 L-14,9 L-5,-4 L-11,-4 Z" fill="#14532a" stroke="#0c3a1c" strokeWidth={1.2} />
              <path d="M0,-20 L5,-12 L-2,-9 Z" fill="#3c9a52" />
            </g>
          ))}
        </g>
      );
    case 'hills':
      return (
        <g stroke="#7a3115" strokeWidth={1.2}>
          {[
            [-15, 4],
            [1, 4],
            [-7, -5],
            [9, -5],
            [-23, -5],
          ].map(([x, y], i) => (
            <rect key={i} x={x} y={y} width={15} height={8} rx={1.5} fill={i % 2 ? '#b2522a' : '#c25f31'} />
          ))}
          <rect x={-7} y={-14} width={15} height={8} rx={1.5} fill="#d06a3a" />
        </g>
      );
    case 'pasture':
      return (
        <g>
          {[
            [-11, 2, 0.85],
            [10, -3, 1],
          ].map(([x, y, k], i) => (
            <g key={i} transform={`translate(${x},${y}) scale(${k})`}>
              <rect x={-7} y={5} width={2.5} height={7} fill="#333" />
              <rect x={4} y={5} width={2.5} height={7} fill="#333" />
              <path d="M-11,2 a5,5 0 0 1 4,-8 a6,6 0 0 1 10,-1 a5,5 0 0 1 6,6 a4,4 0 0 1 -2,8 h-15 a4,4 0 0 1 -3,-5 z" fill="#fbfbf3" stroke="#9aa08a" strokeWidth={1} />
              <ellipse cx={11} cy={-2} rx={4.5} ry={3.5} fill="#3a3a3a" />
            </g>
          ))}
        </g>
      );
    case 'field':
      return (
        <g stroke="#9a6a10" strokeWidth={1.4} strokeLinecap="round">
          {[-12, -4, 4, 12].map((x, i) => (
            <g key={i} transform={`translate(${x},0) rotate(${(i - 1.5) * 8})`}>
              <line x1={0} y1={14} x2={0} y2={-6} />
              {[-14, -9, -4, 1].map((y) => (
                <g key={y}>
                  <ellipse cx={-2.6} cy={y} rx={2.2} ry={3.4} fill="#f6d46a" transform={`rotate(-25 -2.6 ${y})`} />
                  <ellipse cx={2.6} cy={y} rx={2.2} ry={3.4} fill="#f6d46a" transform={`rotate(25 2.6 ${y})`} />
                </g>
              ))}
            </g>
          ))}
        </g>
      );
    case 'mountain':
      return (
        <g strokeLinejoin="round">
          <path d="M-26,12 L-8,-14 L8,12 Z" fill="#5d6773" stroke="#3d454f" strokeWidth={1.2} />
          <path d="M-8,-14 L-13,-7 L-9,-9 L-5,-6 Z" fill="#fff" />
          <path d="M-10,12 L8,-20 L26,12 Z" fill="#717c89" stroke="#3d454f" strokeWidth={1.2} />
          <path d="M8,-20 L2,-10 L6,-12 L10,-9 L14,-12 Z" fill="#fff" />
        </g>
      );
    case 'wasteland':
      return (
        <g>
          <path d="M-26,12 Q-12,-2 2,12 Z" fill="#c9ad72" />
          <path d="M-4,12 Q12,-6 26,12 Z" fill="#bfa166" />
          <g transform="translate(-2,-4)" fill="#4f8a3c" stroke="#2f5a22" strokeWidth={1}>
            <rect x={-3} y={-12} width={6} height={24} rx={3} />
            <path d="M-3,2 h-6 a2.5,2.5 0 0 1 -2.5,-2.5 v-7 a2.5,2.5 0 0 1 5,0 v4.5 h3.5 z" />
            <path d="M3,-2 h6 a2.5,2.5 0 0 0 2.5,-2.5 v-5 a2.5,2.5 0 0 0 -5,0 v2.5 h-3.5 z" />
          </g>
        </g>
      );
  }
}

function HarborBadge({ resource }: { resource: Resource | null }) {
  return (
    <g>
      <rect x={-17} y={-17} width={34} height={34} rx={8} fill={resource ? RES_COLOR[resource] : '#3b82c4'} stroke="#fff" strokeWidth={2.5} />
      <text y={-1} className="harbor-res">
        {resource ? RES_ICON[resource] : '?'}
      </text>
      <rect x={-15} y={4} width={30} height={12} rx={3} fill="#fff" />
      <text y={13.5} className="harbor-rate">
        {resource ? '2:1' : '3:1'}
      </text>
    </g>
  );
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
          <feDropShadow dx="0" dy="2.5" stdDeviation="2" floodColor="#000" floodOpacity="0.45" />
        </filter>
        <radialGradient id="token" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#fffdf5" />
          <stop offset="1" stopColor="#ecdcb4" />
        </radialGradient>
      </defs>

      {/* coastline: shallow water, then beach */}
      <g className="coast">
        {board.tiles.map((t) => (
          <polygon key={`w${t.id}`} points={hexAt(t, 1.42)} fill="#5fb3e0" stroke="#5fb3e0" strokeWidth={14} strokeLinejoin="round" />
        ))}
        {board.tiles.map((t) => (
          <polygon key={`s${t.id}`} points={hexAt(t, 1.16)} fill="#f2dc9e" stroke="#f2dc9e" strokeWidth={10} strokeLinejoin="round" />
        ))}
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
          <g key={t.id} className={clickable ? 'tile clickable' : 'tile'} onClick={clickable ? () => props.onTile?.(t.id) : undefined}>
            <polygon points={pts} fill={`url(#g-${t.terrain})`} stroke="#f7ecd0" strokeWidth={3.5} strokeLinejoin="round" />
            <polygon points={hexAt(t, 0.88)} fill="none" stroke="#ffffff" strokeOpacity={0.18} strokeWidth={2} />
            <g transform={`translate(${cx},${cy - (t.number !== null ? 20 : 2)}) scale(${t.number !== null ? 0.95 : 1.3})`} className="art">
              <TerrainArt terrain={t.terrain} />
            </g>
            {t.number !== null && (
              <g filter="url(#shadow)">
                <circle cx={cx} cy={cy + 18} r={17} fill="url(#token)" stroke={hot ? '#c0281c' : '#8a7448'} strokeWidth={hot ? 2.5 : 1.5} />
                <text x={cx} y={cy + 23} className={`token ${hot ? 'hot' : ''}`}>
                  {t.number}
                </text>
                {Array.from({ length: pips(t.number) }, (_, i) => (
                  <circle key={i} cx={cx + (i - (pips(t.number!) - 1) / 2) * 4} cy={cy + 29} r={1.4} className={`pip ${hot ? 'hot' : ''}`} />
                ))}
              </g>
            )}
            {view.raiderTile === t.id && (
              <g className="raider" transform={`translate(${cx + (t.number !== null ? 27 : 0)},${cy + (t.number !== null ? 4 : 14)})`} filter="url(#shadow)">
                <ellipse cx={0} cy={13} rx={10} ry={3.5} fill="#000" opacity={0.3} />
                <path d="M-9,13 Q-10,-2 -6,-8 Q0,-16 6,-8 Q10,-2 9,13 Z" fill="#2b2233" stroke="#120d17" strokeWidth={1.2} />
                <circle cx={0} cy={-10} r={6.5} fill="#2b2233" stroke="#120d17" strokeWidth={1.2} />
                <circle cx={-2.2} cy={-10.5} r={1.1} fill="#ffcf4a" />
                <circle cx={2.2} cy={-10.5} r={1.1} fill="#ffcf4a" />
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
            <g key={e.id} filter="url(#shadow)">
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1d1a14" strokeWidth={11} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colorOf[owner]} strokeWidth={7.5} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeOpacity={0.35} strokeWidth={2} strokeLinecap="round" transform="translate(0,-1.5)" />
            </g>
          );
        if (he.has(e.id))
          return (
            <g key={e.id} className="spot" onClick={() => props.onEdge?.(e.id)}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} className="edge-hint" />
              <line x1={a.x * S} y1={a.y * S} x2={b.x * S} y2={b.y * S} stroke="transparent" strokeWidth={24} />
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
              <g transform={`translate(${x},${y})`} filter="url(#shadow)">
                <path d="M-11,10 L-11,-2 L0,-13 L11,-2 L11,10 Z" fill={fill} stroke="#1d1a14" strokeWidth={2.2} strokeLinejoin="round" />
                <path d="M0,-13 L11,-2 L11,10 L3,10 L3,-5 Z" fill="#000" opacity={0.18} />
                <rect x={-3} y={2} width={6} height={8} fill="#1d1a14" opacity={0.55} />
              </g>
            ) : (
              <g transform={`translate(${x},${y})`} filter="url(#shadow)">
                <path d="M-16,12 L-16,-3 L-8,-13 L0,-3 L0,-7 L16,-7 L16,12 Z" fill={fill} stroke="#1d1a14" strokeWidth={2.2} strokeLinejoin="round" />
                <path d="M0,-7 L16,-7 L16,12 L0,12 Z" fill="#000" opacity={0.16} />
                <path d="M2,-7 L9,-17 L16,-7" fill={fill} stroke="#1d1a14" strokeWidth={2.2} strokeLinejoin="round" />
                <rect x={-11} y={2} width={5} height={10} fill="#1d1a14" opacity={0.55} />
                <rect x={5} y={-1} width={6} height={5} fill="#fff6c8" opacity={0.85} />
              </g>
            );
          return (
            <g key={v.id} className={isTarget ? 'spot' : undefined} onClick={isTarget ? () => props.onVertex?.(v.id) : undefined}>
              {shape}
              {isTarget && <circle cx={x} cy={y} r={21} className="vertex-hint ring" />}
            </g>
          );
        }
        if (hv.has(v.id))
          return (
            <g key={v.id} className="spot" onClick={() => props.onVertex?.(v.id)}>
              <circle cx={x} cy={y} r={20} fill="transparent" />
              <circle cx={x} cy={y} r={9} className="vertex-hint" />
            </g>
          );
        return null;
      })}
    </svg>
  );
}

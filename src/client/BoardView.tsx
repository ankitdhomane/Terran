import { useMemo } from 'react';
import type { GameView } from '../shared/engine';
import type { TerrainType } from '../shared/types';
import { RES_ICON } from './ui';

const S = 60; // pixels per hex-size unit

export const TERRAIN_COLOR: Record<TerrainType, string> = {
  forest: '#2f7d3b',
  hills: '#c4673a',
  pasture: '#9ad36a',
  field: '#eac54f',
  mountain: '#8d939b',
  wasteland: '#d9c79a',
};

const TERRAIN_ICON: Record<TerrainType, string> = {
  forest: '🌲',
  hills: '🧱',
  pasture: '🐑',
  field: '🌾',
  mountain: '⛰️',
  wasteland: '🏜️',
};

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
    const m = 0.9;
    const minX = (Math.min(...xs) - m) * S;
    const minY = (Math.min(...ys) - m) * S;
    return `${minX} ${minY} ${(Math.max(...xs) - Math.min(...xs) + 2 * m) * S} ${(Math.max(...ys) - Math.min(...ys) + 2 * m) * S}`;
  }, [board]);

  const hv = new Set(highlights.vertices ?? []);
  const he = new Set(highlights.edges ?? []);
  const ht = new Set(highlights.tiles ?? []);

  return (
    <svg className="board" viewBox={box} preserveAspectRatio="xMidYMid meet">
      {/* tiles */}
      {board.tiles.map((t) => {
        const pts = t.vertices.map((v) => `${board.vertices[v].x * S},${board.vertices[v].y * S}`).join(' ');
        const clickable = ht.has(t.id);
        return (
          <g key={t.id} className={clickable ? 'tile clickable' : 'tile'} onClick={clickable ? () => props.onTile?.(t.id) : undefined}>
            <polygon points={pts} fill={TERRAIN_COLOR[t.terrain]} stroke="#f3e6c4" strokeWidth={3} />
            <text x={t.x * S} y={t.y * S - 22} className="tile-icon">
              {TERRAIN_ICON[t.terrain]}
            </text>
            {t.number !== null && (
              <g>
                <circle cx={t.x * S} cy={t.y * S + 8} r={17} fill="#fbf3dc" stroke="#6b5a3a" strokeWidth={1.5} />
                <text x={t.x * S} y={t.y * S + 13} className={`token ${t.number === 6 || t.number === 8 ? 'hot' : ''}`}>
                  {t.number}
                </text>
                <text x={t.x * S} y={t.y * S + 22} className={`pips ${t.number === 6 || t.number === 8 ? 'hot' : ''}`}>
                  {'•'.repeat(pips(t.number))}
                </text>
              </g>
            )}
            {view.raiderTile === t.id && (
              <g className="raider">
                <circle cx={t.x * S + 26} cy={t.y * S - 2} r={13} fill="#222" opacity={0.85} />
                <text x={t.x * S + 26} y={t.y * S + 4} className="raider-icon">
                  🗡️
                </text>
              </g>
            )}
            {clickable && <polygon points={pts} className="tile-hint" />}
          </g>
        );
      })}

      {/* harbors */}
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
        const hx = (mx + (dx / len) * 0.55) * S;
        const hy = (my + (dy / len) * 0.55) * S;
        return (
          <g key={h.id} className="harbor">
            <line x1={a.x * S} y1={a.y * S} x2={hx} y2={hy} />
            <line x1={b.x * S} y1={b.y * S} x2={hx} y2={hy} />
            <circle cx={hx} cy={hy} r={16} />
            <text x={hx} y={hy - 1} className="harbor-rate">
              {h.resource ? '2:1' : '3:1'}
            </text>
            <text x={hx} y={hy + 11} className="harbor-res">
              {h.resource ? RES_ICON[h.resource] : '?'}
            </text>
          </g>
        );
      })}

      {/* roads */}
      {board.edges.map((e) => {
        const owner = view.roads[e.id];
        const a = board.vertices[e.a];
        const b = board.vertices[e.b];
        const x1 = a.x * S + (b.x - a.x) * S * 0.15;
        const y1 = a.y * S + (b.y - a.y) * S * 0.15;
        const x2 = b.x * S - (b.x - a.x) * S * 0.15;
        const y2 = b.y * S - (b.y - a.y) * S * 0.15;
        if (owner)
          return (
            <g key={e.id}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#222" strokeWidth={11} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colorOf[owner]} strokeWidth={7} strokeLinecap="round" />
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
              <path d={`M${x - 10},${y + 9} L${x - 10},${y - 3} L${x},${y - 13} L${x + 10},${y - 3} L${x + 10},${y + 9} Z`} fill={fill} stroke="#222" strokeWidth={2.5} />
            ) : (
              <path
                d={`M${x - 15},${y + 11} L${x - 15},${y - 4} L${x - 7},${y - 14} L${x + 1},${y - 4} L${x + 1},${y - 6} L${x + 15},${y - 6} L${x + 15},${y + 11} Z`}
                fill={fill}
                stroke="#222"
                strokeWidth={2.5}
              />
            );
          return (
            <g key={v.id} className={isTarget ? 'spot' : undefined} onClick={isTarget ? () => props.onVertex?.(v.id) : undefined}>
              {shape}
              {isTarget && <circle cx={x} cy={y} r={19} className="vertex-hint ring" />}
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

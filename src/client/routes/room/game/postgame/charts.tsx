import type { ReactNode } from 'react';
import type { ReplayFrame } from '@shared/protocol';
import type { Player } from '@shared/types';

export interface Bar {
  key: string;
  label: ReactNode;
  title?: string;
  value: number;
  expected?: number;
  color: string;
}

/** Vertical bars with the value on top and an optional dashed "expected" outline. */
export function BarChart({ bars }: { bars: Bar[] }) {
  const max = Math.max(1, ...bars.map((b) => Math.max(b.value, b.expected ?? 0)));
  return (
    <div className="bar-chart" role="img" aria-label={bars.map((b) => `${b.title ?? b.key}: ${b.value}`).join(', ')}>
      {bars.map((b) => (
        <div className="bar-col" key={b.key} title={`${b.title ?? b.key}: ${b.value}${b.expected !== undefined ? ` (expected about ${b.expected.toFixed(1)})` : ''}`}>
          <div className="bar-track">
            {b.expected !== undefined && <div className="bar-expected" style={{ height: `${(b.expected / max) * 100}%` }} />}
            <div className="bar" style={{ height: `${(b.value / max) * 100}%`, background: b.color }}>
              <span className="bar-value">{b.value}</span>
            </div>
          </div>
          <div className="bar-label">{b.label}</div>
        </div>
      ))}
    </div>
  );
}

/** Each player's points at the end of every turn, as lines. */
export function PointsChart({ frames, players }: { frames: ReplayFrame[]; players: Player[] }) {
  // The last frame of each turn (turn 0 is the opening placement).
  const byTurn = new Map<number, ReplayFrame>();
  for (const f of frames) byTurn.set(f.turn, f);
  const turns = [...byTurn.keys()].sort((a, b) => a - b);
  if (turns.length < 2) return <p className="muted">Not enough turns to chart.</p>;
  const maxPts = Math.max(2, ...frames.map((f) => Math.max(...Object.values(f.points))));
  const W = 640;
  const H = 220;
  const pad = { l: 30, r: 12, t: 10, b: 24 };
  const x = (i: number) => pad.l + (i / (turns.length - 1)) * (W - pad.l - pad.r);
  const y = (p: number) => H - pad.b - (p / maxPts) * (H - pad.t - pad.b);
  const gridStep = maxPts > 12 ? 4 : 2;
  const xTicks = Math.min(8, turns.length);
  return (
    <svg className="points-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Points over the game">
      {Array.from({ length: Math.floor(maxPts / gridStep) + 1 }, (_, k) => k * gridStep).map((p) => (
        <g key={p}>
          <line x1={pad.l} x2={W - pad.r} y1={y(p)} y2={y(p)} className="grid" />
          <text x={pad.l - 6} y={y(p) + 4} className="axis" textAnchor="end">
            {p}
          </text>
        </g>
      ))}
      {Array.from({ length: xTicks }, (_, k) => Math.round((k / (xTicks - 1)) * (turns.length - 1))).map((i) => (
        <text key={i} x={x(i)} y={H - 6} className="axis" textAnchor="middle">
          {turns[i] === 0 ? 'start' : `T${turns[i]}`}
        </text>
      ))}
      {players.map((pl) => {
        const d = turns.map((t, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(byTurn.get(t)!.points[pl.id] ?? 0).toFixed(1)}`).join(' ');
        return (
          <g key={pl.id}>
            <path d={d} className="line-halo" />
            <path d={d} className="line" stroke={pl.color}>
              <title>{pl.name}</title>
            </path>
          </g>
        );
      })}
      <g className="legend">
        {players.map((pl, i) => (
          <g key={pl.id} transform={`translate(${pad.l + 8 + (i % 4) * 150},${pad.t + 6 + Math.floor(i / 4) * 16})`}>
            <rect width={10} height={10} rx={2} fill={pl.color} stroke="#0f172a" strokeWidth={0.8} />
            <text x={15} y={9} className="axis">
              {pl.name}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}

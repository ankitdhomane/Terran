import type { TerrainType } from '@shared/types';

/** Light and dark ends of each terrain's gradient. */
export const TERRAIN_GRAD: Record<TerrainType, [string, string]> = {
  forest: ['#46a85a', '#1f6a31'],
  hills: ['#e58758', '#a94a24'],
  pasture: ['#ace27a', '#6aaf3e'],
  field: ['#f7d566', '#d19e22'],
  mountain: ['#a9b2bd', '#6c7682'],
  wasteland: ['#efdfb4', '#c7ae78'],
};

/** Hand-drawn style terrain art, centred on (0,0), about 50px wide. */
export function TerrainArt({ terrain }: { terrain: TerrainType }) {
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

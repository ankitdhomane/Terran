import { MAPS } from '@shared/maps';
import type { MapId, TerrainType } from '@shared/types';
import { TERRAIN_GRAD } from '../game/board/TerrainArt';

const ORDER: TerrainType[] = ['forest', 'field', 'pasture', 'hills', 'mountain', 'field', 'forest', 'pasture', 'mountain', 'hills', 'wasteland'];

/** Small picture of a map's shape: one coloured hex per tile. Random maps show grey hexes. */
export function MapThumb({ mapId, mystery }: { mapId: MapId; mystery?: boolean }) {
  const rows = MAPS[mapId].rows;
  const r = 10;
  const w = Math.sqrt(3) * r;
  const widest = Math.max(...rows);
  const hexes: { x: number; y: number; fill: string }[] = [];
  let n = 0;
  rows.forEach((count, row) => {
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * w;
      const y = (row - (rows.length - 1) / 2) * r * 1.5;
      const t = ORDER[(n * 7 + row) % ORDER.length];
      hexes.push({ x, y, fill: mystery ? (n % 2 ? '#cbd5e1' : '#94a3b8') : TERRAIN_GRAD[t][0] });
      n++;
    }
  });
  const half = (widest * w) / 2 + 4;
  const halfH = ((rows.length - 1) * r * 1.5) / 2 + r + 4;
  const pts = [0, 1, 2, 3, 4, 5].map((k) => {
    const a = (Math.PI / 3) * k - Math.PI / 2;
    return `${(Math.cos(a) * r * 0.94).toFixed(2)},${(Math.sin(a) * r * 0.94).toFixed(2)}`;
  }).join(' ');
  return (
    <svg className="map-thumb" viewBox={`${-half} ${-halfH} ${half * 2} ${halfH * 2}`} aria-hidden="true">
      {hexes.map((h, i) => (
        <polygon key={i} points={pts} transform={`translate(${h.x.toFixed(2)} ${h.y.toFixed(2)})`} fill={h.fill} />
      ))}
      {mystery && (
        <text x="0" y="0" dy=".35em" textAnchor="middle" className="map-thumb-q">?</text>
      )}
    </svg>
  );
}

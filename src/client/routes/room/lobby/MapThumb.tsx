import { MAPS, tileCentres } from '@shared/maps';
import type { MapId, TerrainType } from '@shared/types';
import { TERRAIN_GRAD } from '../game/board/TerrainArt';

const ORDER: TerrainType[] = ['forest', 'field', 'pasture', 'hills', 'mountain', 'field', 'forest', 'pasture', 'mountain', 'hills', 'wasteland'];

/** Small picture of a map's shape: one coloured hex per tile. Random maps show grey hexes. */
export function MapThumb({ mapId, mystery }: { mapId: MapId; mystery?: boolean }) {
  const r = 10;
  const hexes = tileCentres(MAPS[mapId]).map((c, n) => ({
    x: c.x * r,
    y: c.y * r,
    fill: mystery ? (n % 2 ? '#cbd5e1' : '#94a3b8') : TERRAIN_GRAD[ORDER[(n * 7) % ORDER.length]][0],
  }));
  const half = Math.max(...hexes.map((h) => Math.abs(h.x))) + (Math.sqrt(3) / 2) * r + 4;
  const halfH = Math.max(...hexes.map((h) => Math.abs(h.y))) + r + 4;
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

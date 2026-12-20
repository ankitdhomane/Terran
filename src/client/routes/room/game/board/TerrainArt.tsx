import type { TerrainType } from '@shared/types';
import { FOG_ART, TERRAIN_ART } from '@client/art/artwork';

/** Light and dark ends of each terrain's gradient. */
export const TERRAIN_GRAD: Record<TerrainType, [string, string]> = {
  forest: ['#34b36a', '#178246'],
  hills: ['#ee8458', '#c9532a'],
  pasture: ['#92d65e', '#5fae3a'],
  field: ['#f8cb50', '#e0a21e'],
  mountain: ['#9aa5b6', '#6e7a8e'],
  wasteland: ['#eadcb8', '#cdb98e'],
  gold: ['#e2b84f', '#a87a1c'],
};

/** Tiles still hidden in fog. */
export const FOG_GRAD: [string, string] = ['#e8eef4', '#aebccb'];

/** Illustrated terrain scene, centred on (0,0), about 64px wide. */
export function TerrainArt({ terrain }: { terrain: TerrainType | 'fog' }) {
  return <g dangerouslySetInnerHTML={{ __html: terrain === 'fog' ? FOG_ART : TERRAIN_ART[terrain] }} />;
}

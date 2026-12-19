// Map definitions. Each map is plain data, so new maps can be added without touching the engine.

import type { FortuneType, MapId, Resource, TerrainType } from './types';

export interface MapDef {
  id: MapId;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  rows: number[]; // tiles per row, top to bottom
  terrain: Partial<Record<TerrainType, number>>;
  numbers: number[];
  harbors: (Resource | null)[]; // null = 3:1
  resourceCardsEach: number;
  fortunes: Record<FortuneType, number>;
}

const repeat = (values: number[], times: number) => values.flatMap((v) => Array(times).fill(v));

export const MAPS: Record<MapId, MapDef> = {
  smallIsle: {
    id: 'smallIsle',
    name: 'Small Isle',
    minPlayers: 2,
    maxPlayers: 4,
    rows: [3, 4, 5, 4, 3],
    terrain: { forest: 4, pasture: 4, field: 4, hills: 3, mountain: 3, wasteland: 1 },
    numbers: [2, 12, ...repeat([3, 4, 5, 6, 8, 9, 10, 11], 2)],
    harbors: [null, null, null, null, 'timber', 'clay', 'wool', 'grain', 'ore'],
    resourceCardsEach: 19,
    fortunes: { guard: 14, victoryPoint: 5, roadBuilder: 2, windfall: 2, monopoly: 2 },
  },
  twinCoast: {
    id: 'twinCoast',
    name: 'Twin Coast',
    minPlayers: 5,
    maxPlayers: 6,
    rows: [3, 4, 5, 6, 5, 4, 3],
    terrain: { forest: 6, pasture: 6, field: 6, hills: 5, mountain: 5, wasteland: 2 },
    numbers: [...repeat([2, 12], 2), ...repeat([3, 4, 5, 6, 8, 9, 10, 11], 3)],
    harbors: [null, null, null, null, null, 'timber', 'clay', 'wool', 'grain', 'ore', 'wool'],
    resourceCardsEach: 24,
    fortunes: { guard: 20, victoryPoint: 5, roadBuilder: 3, windfall: 3, monopoly: 3 },
  },
  greatArchipelago: {
    id: 'greatArchipelago',
    name: 'Great Archipelago',
    minPlayers: 7,
    maxPlayers: 8,
    rows: [4, 5, 6, 7, 6, 5, 4],
    terrain: { forest: 7, pasture: 7, field: 7, hills: 6, mountain: 7, wasteland: 3 },
    numbers: [...repeat([2, 12], 2), ...repeat([3, 11], 3), ...repeat([4, 5, 6, 8, 9, 10], 4)],
    harbors: [null, null, null, null, null, null, 'timber', 'clay', 'wool', 'grain', 'ore', 'wool', 'grain'],
    resourceCardsEach: 29,
    fortunes: { guard: 26, victoryPoint: 5, roadBuilder: 4, windfall: 4, monopoly: 4 },
  },
};

export function suggestedMap(playerCount: number): MapId {
  if (playerCount <= 4) return 'smallIsle';
  if (playerCount <= 6) return 'twinCoast';
  return 'greatArchipelago';
}

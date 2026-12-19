// Map definitions. Each map is plain data, so new maps can be added without touching the engine.

import type { FortuneType, MapId, Resource, TerrainType } from './types';

export interface MapDef {
  id: MapId;
  name: string;
  /** One line for the room settings page. */
  blurb: string;
  minPlayers: number;
  maxPlayers: number;
  /**
   * The island's shape, drawn as text: one string per row of hexes, `o` for a land tile and any
   * other character for sea. Each hex takes two characters, and each row is shifted half a hex from
   * the one above, so land tiles in neighbouring rows sit one character apart (see the maps below).
   */
  layout: string[];
  terrain: Partial<Record<TerrainType, number>>;
  numbers: number[];
  harbors: (Resource | null)[]; // null = 3:1
  resourceCardsEach: number;
  fortunes: Record<FortuneType, number>;
}

const repeat = (values: number[], times: number) => values.flatMap((v) => Array(times).fill(v));

/** A classic hexagon-ish island, written as tiles per row (each row centred under the last). */
const centred = (rows: number[]) => {
  const widest = Math.max(...rows);
  return rows.map((n) => ' '.repeat(widest - n) + Array(n).fill('o').join(' '));
};

// Tiles, numbers, harbors and decks depend only on the island's size, so every map of the same
// size shares them. That keeps the game equally balanced whichever shape the host picks.
type Contents = Omit<MapDef, 'id' | 'name' | 'blurb' | 'minPlayers' | 'maxPlayers' | 'layout'>;

const SMALL: Contents = {
  // 19 tiles, 2-4 players
  terrain: { forest: 4, pasture: 4, field: 4, hills: 3, mountain: 3, wasteland: 1 },
  numbers: [2, 12, ...repeat([3, 4, 5, 6, 8, 9, 10, 11], 2)],
  harbors: [null, null, null, null, 'timber', 'clay', 'wool', 'grain', 'ore'],
  resourceCardsEach: 19,
  fortunes: { guard: 14, victoryPoint: 5, roadBuilder: 2, windfall: 2, monopoly: 2 },
};

const MEDIUM: Contents = {
  // 30 tiles, 5-6 players
  terrain: { forest: 6, pasture: 6, field: 6, hills: 5, mountain: 5, wasteland: 2 },
  numbers: [...repeat([2, 12], 2), ...repeat([3, 4, 5, 6, 8, 9, 10, 11], 3)],
  harbors: [null, null, null, null, null, 'timber', 'clay', 'wool', 'grain', 'ore', 'wool'],
  resourceCardsEach: 24,
  fortunes: { guard: 20, victoryPoint: 5, roadBuilder: 3, windfall: 3, monopoly: 3 },
};

const LARGE: Contents = {
  // 37 tiles, 7-8 players
  terrain: { forest: 7, pasture: 7, field: 7, hills: 6, mountain: 7, wasteland: 3 },
  numbers: [...repeat([2, 12], 2), ...repeat([3, 11], 3), ...repeat([4, 5, 6, 8, 9, 10], 4)],
  harbors: [null, null, null, null, null, null, 'timber', 'clay', 'wool', 'grain', 'ore', 'wool', 'grain'],
  resourceCardsEach: 29,
  fortunes: { guard: 26, victoryPoint: 5, roadBuilder: 4, windfall: 4, monopoly: 4 },
};

const small = { ...SMALL, minPlayers: 2, maxPlayers: 4 };
const medium = { ...MEDIUM, minPlayers: 5, maxPlayers: 6 };
const large = { ...LARGE, minPlayers: 7, maxPlayers: 8 };

export const MAPS: Record<MapId, MapDef> = {
  smallIsle: {
    ...small,
    id: 'smallIsle',
    name: 'Small Isle',
    blurb: 'The classic round island.',
    layout: centred([3, 4, 5, 4, 3]),
  },
  crescentBay: {
    ...small,
    id: 'crescentBay',
    name: 'Crescent Bay',
    blurb: 'A curved island hugging a sheltered bay full of harbors.',
    layout: [
      '  o o o o o',
      ' o o o',
      'o o o',
      ' o o o',
      '  o o o o o',
    ],
  },
  longReach: {
    ...small,
    id: 'longReach',
    name: 'Long Reach',
    blurb: 'A long, slanted island. Lots of coast, tight in the middle.',
    layout: [
      'o o o o',
      ' o o o o o',
      '  o o o o o',
      '   o o o o o',
    ],
  },
  twinCoast: {
    ...medium,
    id: 'twinCoast',
    name: 'Twin Coast',
    blurb: 'The classic island, stretched for more players.',
    layout: centred([3, 4, 5, 6, 5, 4, 3]),
  },
  lagoon: {
    ...medium,
    id: 'lagoon',
    name: 'Lagoon',
    blurb: 'A ring of land around a calm lagoon, with harbors inside and out.',
    layout: [
      '   o o o o',
      '  o o o o o',
      ' o o . . o o',
      'o o . . . o o',
      ' o o . . o o',
      '  o o o o o',
      '   o o o o',
    ],
  },
  hourglass: {
    ...medium,
    id: 'hourglass',
    name: 'Hourglass',
    blurb: 'Two halves joined by a narrow neck worth fighting over.',
    layout: [
      'o o o o o',
      ' o o o o',
      'o o o o o',
      '   o o',
      'o o o o o',
      ' o o o o',
      'o o o o o',
    ],
  },
  greatArchipelago: {
    ...large,
    id: 'greatArchipelago',
    name: 'Great Archipelago',
    blurb: 'The classic island, as big as it gets.',
    layout: centred([4, 5, 6, 7, 6, 5, 4]),
  },
  inlandSea: {
    ...large,
    id: 'inlandSea',
    name: 'Inland Sea',
    blurb: 'A wide island with a small sea in its heart.',
    layout: [
      '    o o o o',
      '   o o o o o o',
      '  o o o . o o o',
      ' o o o . . o o o',
      '  o o o . o o o',
      '   o o o o o',
      '      o o o o',
    ],
  },
  serpent: {
    ...large,
    id: 'serpent',
    name: 'Serpent',
    blurb: 'A long diagonal island from one corner to the other.',
    layout: [
      'o o o o',
      ' o o o o o',
      '  o o o o o o',
      '   o o o o o o o',
      '    o o o o o o',
      '     o o o o o',
      '        o o o o',
    ],
  },
};

/** Centres of the land tiles, in hex units (a hex has radius 1), centred on 0,0. */
export function tileCentres(def: MapDef): { x: number; y: number }[] {
  const cells: { col: number; row: number }[] = [];
  def.layout.forEach((line, row) => [...line].forEach((ch, col) => ch === 'o' && cells.push({ col, row })));
  const minC = Math.min(...cells.map((c) => c.col));
  const maxC = Math.max(...cells.map((c) => c.col));
  const minR = Math.min(...cells.map((c) => c.row));
  const maxR = Math.max(...cells.map((c) => c.row));
  return cells.map(({ col, row }) => ({
    x: ((col - (minC + maxC) / 2) * Math.sqrt(3)) / 2,
    y: (row - (minR + maxR) / 2) * 1.5,
  }));
}

/** Maps that suit this many players, the classic one first. */
export function mapsFor(playerCount: number): MapId[] {
  return (Object.keys(MAPS) as MapId[]).filter((id) => playerCount >= MAPS[id].minPlayers && playerCount <= MAPS[id].maxPlayers);
}

export function suggestedMap(playerCount: number): MapId {
  if (playerCount <= 4) return 'smallIsle';
  if (playerCount <= 6) return 'twinCoast';
  return 'greatArchipelago';
}

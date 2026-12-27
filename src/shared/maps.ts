// Map definitions. Each map is plain data, so new maps can be added without touching the engine.

import type { BoardMapId, FortuneType, GameMode, MapId, Resource, TerrainType } from './types';

export interface MapDef {
  id: BoardMapId;
  name: string;
  /** One line for the room settings page. */
  blurb: string;
  minPlayers: number;
  maxPlayers: number;
  /** The group size the map is built for. Smaller groups can pick it, but "Random" won't deal it to them. */
  randomFrom?: number;
  /**
   * The island's shape, drawn as text: one string per row of hexes, `o` for a land tile and any
   * other character for sea. Each hex takes two characters, and each row is shifted half a hex from
   * the one above, so land tiles in neighbouring rows sit one character apart (see the maps below).
   * A letter from FIXED_TILES is a land tile whose terrain is always the same (no number yet).
   * Fog of war: `x` is a random tile that starts hidden in fog, and a capital letter (`G`) is a
   * fixed tile in fog. A road that touches a fogged tile, by edge or corner, uncovers it.
   */
  layout: string[];
  /** Terrain for the `o` tiles (and `x` tiles, unless fogTerrain is given), shuffled each game. */
  terrain: Partial<Record<TerrainType, number>>;
  /**
   * Open regions: every connected group of `o` tiles gets one of each `terrain` and `numbers`, and
   * the rest of the open terrain and `allNumbers` are shared out between the groups.
   */
  openRegions?: { terrain: TerrainType[]; numbers: number[]; allNumbers: number[] };
  /** Terrain for the `x` (fog) tiles only, shuffled each game. */
  fogTerrain?: Partial<Record<TerrainType, number>>;
  numbers: number[];
  /** null = 3:1. At most one 2:1 harbor per resource on a map, except Mistwood and Gold Basin, which are built around theirs (Ankit's rule). */
  harbors: (Resource | null)[];
  resourceCardsEach: number;
  fortunes: Record<FortuneType, number>;
  /** Harbors on the coast of an inner lake, as opposed to the outer coast (`harbors`). */
  lakeHarbors?: (Resource | null)[];
  /** Harbors go only on the coast of `o` tiles (the open, random ones), never by fog or fixed tiles. */
  harborsOnOpenCoast?: boolean;
  /** Classic rules only (Frontier's tile effects don't mix with fog yet). */
  classicOnly?: boolean;
  /** Only when the host picks it: never chosen by "Random map". */
  pickOnly?: boolean;
}

/** A Gold tile always carries a 6 (Ankit's rule). */
export const GOLD_NUMBER = 6;

/** Layout letters for tiles whose terrain never changes. */
export const FIXED_TILES: Record<string, TerrainType> = {
  f: 'forest',
  w: 'wasteland',
  g: 'gold',
  F: 'forest',
  W: 'wasteland',
  G: 'gold',
};
/** Tiles that get a terrain from the shuffled pool: `o` in plain view, `x` in fog. */
export const isRandomTile = (ch: string) => ch === 'o' || ch === 'x';
export const isLand = (ch: string) => isRandomTile(ch) || Object.hasOwn(FIXED_TILES, ch);
const isFogLetter = (ch: string) => ch === 'x' || (Object.hasOwn(FIXED_TILES, ch) && ch === ch.toUpperCase());

/** Tiles (by id) that start the game hidden in fog. Empty on maps without fog. */
export function fogTiles(def: MapDef): number[] {
  return tileLetters(def).flatMap((ch, i) => (isFogLetter(ch) ? [i] : []));
}

const repeat = <T,>(values: T[], times: number): T[] => values.flatMap((v) => Array(times).fill(v));

/** A classic hexagon-ish island, written as tiles per row (each row centred under the last). */
const centred = (rows: number[]) => {
  const widest = Math.max(...rows);
  return rows.map((n) => ' '.repeat(widest - n) + Array(n).fill('o').join(' '));
};

// Tiles, numbers, harbors and decks depend only on the island's size, so every map of the same
// size shares them. That keeps the game equally balanced whichever shape the host picks.
type Contents = Omit<MapDef, 'id' | 'name' | 'blurb' | 'minPlayers' | 'maxPlayers' | 'randomFrom' | 'layout'>;

// One desert each (Ankit's rule): only Desert Coves, Mistwood and Gold Basin, which are built around theirs, have more.
export const SMALL: Contents = {
  // 19 tiles, 2-4 players
  terrain: { forest: 4, pasture: 4, field: 4, hills: 3, mountain: 3, wasteland: 1 },
  numbers: [2, 12, ...repeat([3, 4, 5, 6, 8, 9, 10, 11], 2)],
  harbors: [null, null, null, null, 'timber', 'clay', 'wool', 'grain', 'ore'],
  resourceCardsEach: 19,
  fortunes: { guard: 14, victoryPoint: 5, roadBuilder: 2, windfall: 2, monopoly: 2 },
};

export const MEDIUM: Contents = {
  // 30 tiles, 5-6 players
  terrain: { forest: 6, pasture: 6, field: 6, hills: 6, mountain: 5, wasteland: 1 },
  numbers: [...repeat([2, 12], 2), ...repeat([3, 4, 5, 6, 8, 9, 10, 11], 3), 4],
  harbors: [null, null, null, null, null, null, 'timber', 'clay', 'wool', 'grain', 'ore'],
  resourceCardsEach: 24,
  fortunes: { guard: 20, victoryPoint: 5, roadBuilder: 3, windfall: 3, monopoly: 3 },
};

export const LARGE: Contents = {
  // 37 tiles, 7-8 players
  terrain: { forest: 7, pasture: 7, field: 8, hills: 7, mountain: 7, wasteland: 1 },
  numbers: [...repeat([2, 12], 2), ...repeat([3, 11], 4), ...repeat([4, 5, 6, 8, 9, 10], 4)],
  harbors: [...repeat([null], 8), 'timber', 'clay', 'wool', 'grain', 'ore'],
  resourceCardsEach: 29,
  fortunes: { guard: 26, victoryPoint: 5, roadBuilder: 4, windfall: 4, monopoly: 4 },
};

const small = { ...SMALL, minPlayers: 2, maxPlayers: 4 };
const medium = { ...MEDIUM, minPlayers: 2, randomFrom: 5, maxPlayers: 6 };
const large = { ...LARGE, minPlayers: 2, randomFrom: 7, maxPlayers: 8 };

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
  mistwood: {
    id: 'mistwood',
    name: 'Mistwood',
    blurb: 'Fog of war. A great forest in plain view; build roads out into the mist to find everything else.',
    minPlayers: 2,
    randomFrom: 4,
    maxPlayers: 8,
    // A wide forest (f) round a lake with a little desert island (w). Everything else is fog (x),
    // including the six corners of the forest's outer ring.
    layout: [
      '    x x x x x',
      '   x x f f x x',
      '  x f f f f f x',
      ' x f f . . f f x',
      'x x f . w . f x x',
      ' x f f . . f f x',
      '  x f f f f f x',
      '   x x f f x x',
      '    x x x x x',
    ],
    // 30 tiles in fog, none of them forest: the 24 forests are all in view.
    // One Gold tile is hidden somewhere out there.
    terrain: { hills: 7, pasture: 7, field: 7, mountain: 7, wasteland: 1, gold: 1 },
    // 53 numbers for the 53 tiles that produce.
    numbers: [...repeat([2, 12], 2), ...repeat([3, 11], 4), ...repeat([4, 5, 6, 8, 9, 10], 6), 3, 4, 5, 9, 10],
    harbors: [null, null, null, null, 'clay', 'wool', 'grain', 'ore'],
    // Timber is all anyone has at first, so the lake shore trades it 2 for 1.
    lakeHarbors: Array(6).fill('timber'),
    resourceCardsEach: 30, // 24 forests: a bigger bank so timber doesn't run dry
    fortunes: { guard: 20, victoryPoint: 5, roadBuilder: 3, windfall: 3, monopoly: 3 },
    pickOnly: true,
  },
  goldBasin: {
    id: 'goldBasin',
    name: 'Gold Basin',
    blurb: 'Two green coasts, a wall of desert, and a misty basin of ore round a Gold tile.',
    minPlayers: 2,
    randomFrom: 5,
    maxPlayers: 8,
    // Green coasts (o) at both ends, a wall of desert (w), and a basin in fog (x) round a Gold tile
    // (g) that everyone can see. Ore is only found in the basin.
    layout: [
      ' o o w x x x x w o o',
      'o o w x x x x x w o o',
      ' o w x x x x x x w o',
      '  w x x x g x x x w',
      ' o w x x x x x x w o',
      'o o w x x x x x w o o',
      ' o o w x x x x w o o',
    ],
    terrain: { forest: 5, hills: 5, pasture: 5, field: 5 },
    fogTerrain: { mountain: 16, forest: 5, hills: 5, pasture: 5, field: 5 },
    // 57 numbers: 20 coast tiles, 36 in the basin and the Gold tile.
    numbers: [...repeat([2, 12], 3), ...repeat([3, 11], 5), ...repeat([4, 5, 6, 8, 9, 10], 6), 3, 4, 5, 9, 10],
    // Ore is all out in the basin, so the coasts trade for it 2 for 1.
    harbors: [null, null, null, null, null, null, null, null, 'ore', 'ore', 'ore', 'ore'],
    harborsOnOpenCoast: true,
    // Like the reference: each coast gets one of each resource plus one extra, and the numbers
    // 4, 5, 9 and 10 plus a 6 or an 8, so the tiles you can see from the start are good ones.
    openRegions: {
      terrain: ['forest', 'hills', 'pasture', 'field'],
      numbers: [4, 5, 9, 10],
      allNumbers: [...repeat([4, 5, 9, 10], 4), 6, 6, 8, 8],
    },
    resourceCardsEach: 30,
    fortunes: { guard: 22, victoryPoint: 5, roadBuilder: 3, windfall: 3, monopoly: 3 },
    pickOnly: true,
  },
  desertCoves: {
    id: 'desertCoves',
    name: 'Desert Coves',
    blurb: 'A ragged island wrapped round three deserts, with deep bays full of harbors.',
    minPlayers: 2,
    randomFrom: 5,
    maxPlayers: 8,
    layout: [
      '      o',
      '     o o o o o o',
      'o   o o o o o',
      ' o o o w   o o',
      '  o o     w o o',
      '   o o w   o o o',
      '    o o o o o',
      '   o o o o o',
      '          o',
      '         o',
    ],
    terrain: { forest: 8, hills: 8, pasture: 8, field: 8, mountain: 7 },
    numbers: [...repeat([2, 12], 2), ...repeat([3, 11], 3), ...repeat([4, 5, 6, 8, 9], 5), ...repeat([10], 4)],
    harbors: [...repeat([null], 6), 'timber', 'clay', 'wool', 'grain', 'ore'],
    resourceCardsEach: 25,
    fortunes: { guard: 22, victoryPoint: 5, roadBuilder: 3, windfall: 3, monopoly: 3 },
  },
  goldRush: {
    id: 'goldRush',
    name: 'Gold Rush',
    blurb: 'Gold lies in the misty heart of the island. Build roads into the fog to find it.',
    minPlayers: 2,
    randomFrom: 4,
    maxPlayers: 6,
    // A patch of fog (x) in the middle hides the Gold tile on one of its 7 tiles; the desert (w) is in view.
    layout: [
      '    o o',
      ' o o o o o',
      'o o x x w o',
      ' o x x x o',
      'o o x x o o',
      ' o o o o o',
      '    o o',
    ],
    terrain: { forest: 5, hills: 4, pasture: 5, field: 5, mountain: 4 },
    fogTerrain: { gold: 1, forest: 1, hills: 2, pasture: 1, field: 1, mountain: 1 },
    numbers: [...repeat([2, 12], 2), ...repeat([3, 4, 5, 6, 8, 9, 10, 11], 3), 5, 9],
    harbors: [null, null, null, null, 'timber', 'clay', 'wool', 'grain', 'ore'],
    resourceCardsEach: 24,
    fortunes: { guard: 20, victoryPoint: 5, roadBuilder: 3, windfall: 3, monopoly: 3 },
  },
};

/** The layout letter of each tile, in tile id order. */
export function tileLetters(def: MapDef): string[] {
  return def.layout.flatMap((line) => [...line].filter(isLand));
}

/** Centres of the land tiles, in hex units (a hex has radius 1), centred on 0,0. */
export function tileCentres(def: MapDef): { x: number; y: number }[] {
  const cells: { col: number; row: number }[] = [];
  def.layout.forEach((line, row) => [...line].forEach((ch, col) => isLand(ch) && cells.push({ col, row })));
  const minC = Math.min(...cells.map((c) => c.col));
  const maxC = Math.max(...cells.map((c) => c.col));
  const minR = Math.min(...cells.map((c) => c.row));
  const maxR = Math.max(...cells.map((c) => c.row));
  return cells.map(({ col, row }) => ({
    x: ((col - (minC + maxC) / 2) * Math.sqrt(3)) / 2,
    y: (row - (minR + maxR) / 2) * 1.5,
  }));
}

/** Maps that "Random map" can pick: the ones built for this many players, the classic one first. */
export function mapsFor(playerCount: number, mode: GameMode = 'classic'): MapId[] {
  return (Object.keys(MAPS) as MapId[]).filter(
    (id) => playerCount >= (MAPS[id].randomFrom ?? MAPS[id].minPlayers) && playerCount <= MAPS[id].maxPlayers && !MAPS[id].pickOnly && mapAllows(id, mode),
  );
}

/** Whether a map can be played in this mode. */
export const mapAllows = (id: MapId, mode: GameMode) => mode === 'classic' || !MAPS[id].classicOnly;

export function suggestedMap(playerCount: number): MapId {
  if (playerCount <= 4) return 'smallIsle';
  if (playerCount <= 6) return 'twinCoast';
  return 'greatArchipelago';
}

/** A board's map name: a built-in map's, or the name its maker gave it. */
export const mapName = (board: { mapId: BoardMapId; mapName?: string }) =>
  board.mapId === 'custom' ? (board.mapName ?? 'Custom map') : MAPS[board.mapId].name;

// Maps made in the map maker: a grid of painted tiles, shared as a short code the host pastes in the lobby.

import { boardScore, buildGeometry, pips, spreadHarbors, tileNeighbors } from './board';
import { GOLD_NUMBER, LARGE, MEDIUM, SMALL, type MapDef } from './maps';
import { Rng } from './rng';
import { RESOURCES, type Board, type Edge, type Harbor, type Resource, type TerrainType } from './types';

/** The painting grid. Odd rows sit half a hex to the right, like the text layouts in maps.ts. */
export const GRID = { cols: 13, rows: 11 } as const;
export const MAX_TILES = 60;
export const MIN_TILES = 9;
export const NAME_MAX = 24;

/** A land tile's terrain: `random` is dealt from a fair mix of the five resources each game. */
export type CellTerrain = 'random' | TerrainType;
export const CELL_TERRAINS: CellTerrain[] = ['random', 'forest', 'hills', 'pasture', 'field', 'mountain', 'wasteland', 'gold'];

export interface CustomCell {
  terrain: CellTerrain;
  /** Starts the game hidden in fog. */
  fog: boolean;
  /** A fixed number, or null to deal one each game. Gold is always a 6; deserts never have one. */
  number: number | null;
}

/** A harbor on side `side` (0 = upper right, then clockwise) of the tile at row, col. */
export interface CustomHarbor {
  row: number;
  col: number;
  side: number;
  resource: Resource | null; // null = 3:1
}

export interface CustomMap {
  name: string;
  minPlayers: number;
  maxPlayers: number;
  /** GRID.rows rows of GRID.cols cells; null is sea. */
  cells: (CustomCell | null)[][];
  /** Painted harbors. None painted: they are spread round the coast each game. */
  harbors: CustomHarbor[];
}

export const NUMBERS = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12];

export const emptyGrid = (): (CustomCell | null)[][] => Array.from({ length: GRID.rows }, () => Array<CustomCell | null>(GRID.cols).fill(null));

export const newCustomMap = (): CustomMap => ({ name: 'My map', minPlayers: 2, maxPlayers: 4, cells: emptyGrid(), harbors: [] });

/** Land cells in reading order: the order of the board's tile ids. */
export function landCells(m: CustomMap): { row: number; col: number; cell: CustomCell }[] {
  const out: { row: number; col: number; cell: CustomCell }[] = [];
  m.cells.forEach((line, row) => line.forEach((cell, col) => cell && out.push({ row, col, cell })));
  return out;
}

/** The neighbouring cell across side `side` (0 = upper right, clockwise, matching a tile's edges). */
export function neighbourCell(row: number, col: number, side: number): [number, number] {
  const odd = row % 2;
  switch (side) {
    case 0:
      return [row - 1, col + odd];
    case 1:
      return [row, col + 1];
    case 2:
      return [row + 1, col + odd];
    case 3:
      return [row + 1, col - 1 + odd];
    case 4:
      return [row, col - 1];
    default:
      return [row - 1, col - 1 + odd];
  }
}

/** The most players a map of this many tiles fits: about 4.5 tiles each, like the built-in maps. */
export const playersFor = (tiles: number) => Math.max(2, Math.min(8, Math.floor(tiles / 4.5)));

/** Bank, harbors and Fortune deck for this many tiles: the built-in set of the nearest size. */
function contentsFor(tiles: number) {
  const base = tiles <= 24 ? SMALL : tiles <= 33 ? MEDIUM : LARGE;
  return { ...base, resourceCardsEach: tiles > 45 ? 30 : base.resourceCardsEach };
}

/** The layout text for these cells, in the same form as the built-in maps (`o` land, `x` fog). */
function layoutOf(m: CustomMap): string[] {
  return m.cells.map((line, row) => {
    const chars = Array(GRID.cols * 2 + 1).fill(' ');
    line.forEach((cell, col) => {
      if (cell) chars[col * 2 + (row % 2)] = cell.fog ? 'x' : 'o';
    });
    return chars.join('').trimEnd();
  });
}

/** Resource terrain dealt to `random` tiles: forest, pasture and field 4 to every 3 hills and mountains. */
const RANDOM_MIX: TerrainType[] = ['forest', 'pasture', 'field', 'hills', 'mountain', 'forest', 'pasture', 'field', 'hills', 'mountain', 'forest', 'pasture', 'field', 'hills', 'mountain', 'forest', 'pasture', 'field'];
/** Numbers dealt to tiles without a fixed one, in an order where any start of the list is balanced. */
const NUMBER_MIX = [6, 8, 5, 9, 4, 10, 3, 11, 5, 9, 4, 10, 3, 11, 6, 8, 2, 12];
const cycle = <T,>(list: T[], n: number) => Array.from({ length: n }, (_, i) => list[i % list.length]);

/** What a map maker map plays as, for the engine and the lobby. */
export function customDef(m: CustomMap): MapDef {
  const land = landCells(m);
  const randoms = land.filter((l) => l.cell.terrain === 'random').length;
  const terrain: Partial<Record<TerrainType, number>> = {};
  for (const t of cycle(RANDOM_MIX, randoms)) terrain[t] = (terrain[t] ?? 0) + 1;
  const producing = land.filter((l) => l.cell.terrain !== 'wasteland');
  const c = contentsFor(land.length);
  return {
    id: 'custom',
    name: m.name.trim() || 'Custom map',
    blurb: `Made in the map maker: ${land.length} tiles.`,
    minPlayers: m.minPlayers,
    maxPlayers: m.maxPlayers,
    layout: layoutOf(m),
    terrain,
    // Not used to deal (fixed numbers stay put), but keeps the count of producing tiles right.
    numbers: producing.map((l) => numberFor(l.cell) ?? 0),
    harbors: c.harbors,
    resourceCardsEach: c.resourceCardsEach,
    fortunes: c.fortunes,
  };
}

const numberFor = (cell: CustomCell) => (cell.terrain === 'gold' ? GOLD_NUMBER : cell.terrain === 'wasteland' ? null : cell.number);

/** Everything wrong with a map that keeps it from being played. Empty when it is ready. */
export function checkCustom(m: CustomMap): string[] {
  const land = landCells(m);
  const problems: string[] = [];
  if (land.length < MIN_TILES) problems.push(`Paint at least ${MIN_TILES} land tiles (${land.length} so far).`);
  if (land.length > MAX_TILES) problems.push(`Use at most ${MAX_TILES} land tiles (${land.length} so far).`);
  if (!land.some((l) => l.cell.terrain === 'wasteland' && !l.cell.fog)) problems.push('Add a desert in plain view: the Raider starts there.');
  if (land.filter((l) => !l.cell.fog && l.cell.terrain !== 'wasteland').length < 3) problems.push('Leave at least 3 tiles that produce out of the fog, for the opening Villages.');
  if (land.length && !connected(m)) problems.push('All land has to join up: roads can’t cross the sea.');
  const most = playersFor(land.length);
  if (m.maxPlayers > most && land.length >= MIN_TILES) problems.push(`${land.length} tiles fit up to ${most} players. Add land or lower the player count.`);
  if (m.minPlayers > m.maxPlayers) problems.push('The fewest players can’t be more than the most.');
  return problems;
}

function connected(m: CustomMap) {
  const land = landCells(m);
  const key = (r: number, c: number) => r * 100 + c;
  const all = new Set(land.map((l) => key(l.row, l.col)));
  const seen = new Set([key(land[0].row, land[0].col)]);
  const queue = [[land[0].row, land[0].col]];
  while (queue.length) {
    const [r, c] = queue.pop()!;
    for (let side = 0; side < 6; side++) {
      const [nr, nc] = neighbourCell(r, c, side);
      if (all.has(key(nr, nc)) && !seen.has(key(nr, nc))) seen.add(key(nr, nc)), queue.push([nr, nc]);
    }
  }
  return seen.size === all.size;
}

/** The board's shape for these cells (all tiles blank). Tile i is landCells(m)[i]. */
export const customGeometry = (m: CustomMap): Board => buildGeometry(customDef(m));

/** Coast edges a harbor may sit on: a corner touches two tiles (Ankit's rule). */
export function harborSpots(board: Board): Edge[] {
  return board.edges.filter(
    (e) => e.tiles.length === 1 && (board.vertices[e.a].tiles.length > 1 || board.vertices[e.b].tiles.length > 1),
  );
}

/** The board edge of a painted harbor, if it still sits on a legal coast. */
export function harborEdge(m: CustomMap, board: Board, h: CustomHarbor): Edge | null {
  const at = landCells(m).findIndex((l) => l.row === h.row && l.col === h.col);
  if (at < 0) return null;
  const edge = board.edges[board.tiles[at].edges[h.side]];
  return harborSpots(board).includes(edge) ? edge : null;
}

/** Painted harbors that still fit the coast, never two on one corner. */
export function cleanHarbors(m: CustomMap, board = customGeometry(m)): CustomHarbor[] {
  const used = new Set<number>();
  return m.harbors.filter((h) => {
    const e = harborEdge(m, board, h);
    if (!e || used.has(e.a) || used.has(e.b)) return false;
    used.add(e.a);
    used.add(e.b);
    return true;
  });
}

/** Deals a map maker map: random tiles and free numbers are shuffled for fairness; painted ones stay. */
export function generateCustomBoard(m: CustomMap, rng: Rng): Board {
  const def = customDef(m);
  const board = buildGeometry(def);
  const land = landCells(m);
  const neighbors = board.tiles.map((t) => tileNeighbors(board, t.id));
  const pool = cycle(RANDOM_MIX, land.filter((l) => l.cell.terrain === 'random').length);
  const isRed = (n: number | null) => n === 6 || n === 8;

  let best: { terrains: TerrainType[]; numbers: (number | null)[]; score: number } | null = null;
  for (let attempt = 0; attempt < 2000; attempt++) {
    const dealt = rng.shuffle([...pool]);
    const terrains = land.map((l) => (l.cell.terrain === 'random' ? dealt.pop()! : l.cell.terrain));
    const free = land.flatMap((l, i) => (terrains[i] !== 'wasteland' && numberFor({ ...l.cell, terrain: terrains[i] }) === null ? [i] : []));
    const nums = rng.shuffle(cycle(NUMBER_MIX, free.length));
    const numbers = land.map((l, i) => (terrains[i] === 'wasteland' ? null : numberFor({ ...l.cell, terrain: terrains[i] })));
    free.forEach((t, i) => (numbers[t] = nums[i]));
    let clashes = 0;
    numbers.forEach((n, t) => {
      if (isRed(n)) for (const u of neighbors[t]) if (u > t && isRed(numbers[u])) clashes++;
    });
    const producing = numbers.filter((n) => n !== null);
    const avg = producing.reduce((sum, n) => sum + pips(n), 0) / Math.max(1, producing.length);
    const score = clashes * 10 + boardScore(terrains, numbers, neighbors, avg);
    if (!best || score < best.score) best = { terrains, numbers, score };
    if (attempt >= 300 && best.score < 10) break;
  }
  board.tiles.forEach((tile) => {
    tile.terrain = best!.terrains[tile.id];
    tile.number = best!.numbers[tile.id];
  });

  const painted = cleanHarbors(m, board);
  const chosen: { edge: Edge; resource: Resource | null }[] = painted.length
    ? painted.map((h) => ({ edge: harborEdge(m, board, h)!, resource: h.resource }))
    : spreadHarbors(board, board.edges.filter((e) => e.tiles.length === 1), def.harbors, rng);
  board.harbors = chosen.map(({ edge, resource }, i): Harbor => ({ id: i, resource, edge: edge.id }));
  for (const h of board.harbors) {
    const e = board.edges[h.edge];
    board.vertices[e.a].harbor = h.id;
    board.vertices[e.b].harbor = h.id;
  }
  board.mapId = 'custom';
  board.mapName = def.name;
  return board;
}

// ---------------------------------------------------------------------------
// Share codes: the map packed into bytes, as URL-safe base64 behind a version tag.

const PREFIX = 'T1.';

export function encodeCustom(m: CustomMap): string {
  const land = landCells(m);
  const bytes: number[] = [];
  const name = new TextEncoder().encode((m.name.trim() || 'Custom map').slice(0, NAME_MAX));
  bytes.push(name.length, ...name, m.minPlayers, m.maxPlayers);
  // Crop to the land, keeping row parity (an odd number of rows off the top would shift the shape).
  const top = land.length ? Math.min(...land.map((l) => l.row)) & ~1 : 0;
  const bottom = land.length ? Math.max(...land.map((l) => l.row)) : 0;
  const left = land.length ? Math.min(...land.map((l) => l.col)) : 0;
  const right = land.length ? Math.max(...land.map((l) => l.col)) : 0;
  bytes.push(top, left, bottom - top + 1, right - left + 1);
  for (let r = top; r <= bottom; r++)
    for (let c = left; c <= right; c++) {
      const cell = m.cells[r][c];
      if (!cell) {
        bytes.push(0);
        continue;
      }
      const n = numberFor(cell) === null || cell.terrain === 'gold' ? null : cell.number;
      bytes.push((CELL_TERRAINS.indexOf(cell.terrain) + 1) | (cell.fog ? 0x10 : 0) | (n !== null ? 0x20 : 0));
      if (n !== null) bytes.push(n);
    }
  const harbors = cleanHarbors(m);
  bytes.push(harbors.length);
  for (const h of harbors)
    bytes.push((h.row - top) * 16 + (h.col - left), h.side | ((h.resource === null ? 0 : RESOURCES.indexOf(h.resource) + 1) << 3));
  const bin = String.fromCharCode(...bytes);
  return PREFIX + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Reads a share code back into a map, or null if it isn't one. The map may still have problems: see checkCustom. */
export function decodeCustom(code: string | undefined | null): CustomMap | null {
  try {
    const text = (code ?? '').trim();
    if (!text.startsWith(PREFIX) || text.length > 1200) return null;
    const bin = atob(text.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/'));
    const b = [...bin].map((ch) => ch.charCodeAt(0));
    let i = 0;
    const next = () => {
      if (i >= b.length) throw new Error('short');
      return b[i++];
    };
    const nameLen = next();
    const name = new TextDecoder().decode(new Uint8Array(Array.from({ length: nameLen }, next))).slice(0, NAME_MAX);
    const minPlayers = Math.min(8, Math.max(2, next()));
    const maxPlayers = Math.min(8, Math.max(2, next()));
    const top = next();
    const left = next();
    const rows = next();
    const cols = next();
    if (top % 2 || top + rows > GRID.rows || left + cols > GRID.cols) return null;
    const cells = emptyGrid();
    for (let r = top; r < top + rows; r++)
      for (let c = left; c < left + cols; c++) {
        const v = next();
        if (!v) continue;
        const terrain = CELL_TERRAINS[(v & 0x0f) - 1];
        if (!terrain) return null;
        let number: number | null = null;
        if (v & 0x20) {
          number = next();
          if (!NUMBERS.includes(number)) return null;
        }
        cells[r][c] = { terrain, fog: !!(v & 0x10), number: terrain === 'wasteland' || terrain === 'gold' ? null : number };
      }
    const harbors: CustomHarbor[] = [];
    for (let n = next(); n > 0; n--) {
      const at = next();
      const v = next();
      const res = v >> 3;
      if (res > RESOURCES.length || (v & 7) > 5) return null;
      harbors.push({ row: top + (at >> 4), col: left + (at & 15), side: v & 7, resource: res ? RESOURCES[res - 1] : null });
    }
    const m: CustomMap = { name, minPlayers, maxPlayers, cells, harbors };
    m.harbors = cleanHarbors(m);
    return m;
  } catch {
    return null;
  }
}

/** A built-in map's shape (and its fixed and fogged tiles) as a starting point in the map maker. */
export function fromLayout(layout: string[], fixed: Record<string, TerrainType>): CustomMap {
  const m = newCustomMap();
  const lines = layout.map((l) => [...l]);
  const first = lines.findIndex((l) => l.some((ch) => ch !== ' ' && ch !== '.'));
  // Rows in the layouts alternate half a hex; shift by one character if this map starts on the other parity.
  const firstCol = lines[first]?.findIndex((ch) => ch !== ' ' && ch !== '.') ?? 0;
  const shift = (firstCol + first) % 2;
  const rows = lines.length;
  const width = Math.max(...lines.map((l) => Math.ceil((l.length + shift) / 2)));
  const top = Math.max(0, Math.floor((GRID.rows - rows) / 4) * 2);
  const left = Math.max(0, Math.floor((GRID.cols - width) / 2));
  lines.forEach((line, r) =>
    line.forEach((ch, x) => {
      const pos = x + shift;
      if (ch === ' ' || ch === '.' || (pos - (r % 2)) % 2) return;
      const row = top + r;
      const col = left + (pos - (r % 2)) / 2;
      if (row >= GRID.rows || col >= GRID.cols) return;
      const lower = ch.toLowerCase();
      const terrain: CellTerrain = Object.hasOwn(fixed, lower) ? fixed[lower] : 'random';
      m.cells[row][col] = { terrain, fog: ch === 'x' || (ch !== lower && Object.hasOwn(fixed, lower)), number: null };
    }),
  );
  return m;
}

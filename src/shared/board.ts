// Board geometry and random board generation.

import { FIXED_TILES, GOLD_NUMBER, MAPS, tileCentres, tileLetters, type MapDef } from './maps';
import { Rng } from './rng';
import type { Board, Edge, Harbor, MapId, Resource, TerrainType, Tile, Vertex } from './types';

const key = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;

/** Builds the tile/vertex/edge graph for a map layout, with all tiles still blank. */
export function buildGeometry(def: MapDef): Board {
  const tiles: Tile[] = [];
  const vertices: Vertex[] = [];
  const edges: Edge[] = [];
  const vertexByKey = new Map<string, number>();
  const edgeByKey = new Map<string, number>();

  for (const { x, y } of tileCentres(def)) {
    const tile: Tile = { id: tiles.length, x, y, terrain: 'wasteland', number: null, vertices: [], edges: [] };
    for (let i = 0; i < 6; i++) {
      const angle = ((60 * i - 90) * Math.PI) / 180;
      const vx = x + Math.cos(angle);
      const vy = y + Math.sin(angle);
      const k = key(vx, vy);
      let vid = vertexByKey.get(k);
      if (vid === undefined) {
        vid = vertices.length;
        vertexByKey.set(k, vid);
        vertices.push({ id: vid, x: vx, y: vy, tiles: [], edges: [], neighbors: [], harbor: null });
      }
      vertices[vid].tiles.push(tile.id);
      tile.vertices.push(vid);
    }
    for (let i = 0; i < 6; i++) {
      const a = tile.vertices[i];
      const b = tile.vertices[(i + 1) % 6];
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      let eid = edgeByKey.get(k);
      if (eid === undefined) {
        eid = edges.length;
        edgeByKey.set(k, eid);
        edges.push({ id: eid, a: Math.min(a, b), b: Math.max(a, b), tiles: [] });
        vertices[a].edges.push(eid);
        vertices[b].edges.push(eid);
        vertices[a].neighbors.push(b);
        vertices[b].neighbors.push(a);
      }
      edges[eid].tiles.push(tile.id);
      tile.edges.push(eid);
    }
    tiles.push(tile);
  }

  return { mapId: def.id, tiles, vertices, edges, harbors: [] };
}

export function tileNeighbors(board: Board, tileId: number): number[] {
  const out = new Set<number>();
  for (const e of board.tiles[tileId].edges) for (const t of board.edges[e].tiles) if (t !== tileId) out.add(t);
  return [...out];
}

/** How likely a number is to roll, as dots out of 36 (2 and 12 are 1, 6 and 8 are 5). */
export const pips = (n: number | null) => (n === null ? 0 : 6 - Math.abs(7 - n));

/**
 * Lower is fairer. Mostly: how far each resource's average odds per tile stray from the board-wide
 * average. A little extra for equal numbers next to each other and for one resource holding the
 * same number twice.
 */
export function boardScore(terrains: TerrainType[], numbers: (number | null)[], neighbors: number[][], avg: number): number {
  const sum: Partial<Record<TerrainType, number>> = {};
  const count: Partial<Record<TerrainType, number>> = {};
  const seen = new Set<string>();
  let score = 0;
  terrains.forEach((t, i) => {
    if (t === 'wasteland') return;
    sum[t] = (sum[t] ?? 0) + pips(numbers[i]);
    count[t] = (count[t] ?? 0) + 1;
    const k = `${t}:${numbers[i]}`;
    if (seen.has(k)) score += 0.15;
    seen.add(k);
    for (const n of neighbors[i]) if (n > i && numbers[n] !== null && numbers[n] === numbers[i]) score += 0.5;
  });
  for (const t of Object.keys(sum) as TerrainType[]) {
    const diff = sum[t]! / count[t]! - avg;
    score += diff * diff * count[t]!;
  }
  return score;
}

/** Generates a random, fair board for the given map. */
export function generateBoard(mapId: MapId, rng: Rng): Board {
  const def = MAPS[mapId];
  const board = buildGeometry(def);

  // Tiles drawn with a letter keep their terrain; every `o` tile gets one from the shuffled pool.
  // A map can give its fog tiles (`x`) a pool of their own, to keep something like Gold under the fog.
  const letters = tileLetters(def);
  const fixed = letters.map((ch) => (Object.hasOwn(FIXED_TILES, ch) ? FIXED_TILES[ch] : null));
  const toList = (counts: Partial<Record<TerrainType, number>>) =>
    Object.entries(counts).flatMap(([t, n]) => Array<TerrainType>(n ?? 0).fill(t as TerrainType));
  const pool = toList(def.terrain);
  const fogPool = def.fogTerrain ? toList(def.fogTerrain) : [];
  const fromFogPool = letters.map((ch) => !!def.fogTerrain && ch === 'x');
  if (pool.length !== fixed.filter((t, i) => t === null && !fromFogPool[i]).length) throw new Error(`Map ${mapId}: terrain count mismatch`);
  if (fogPool.length !== fromFogPool.filter(Boolean).length) throw new Error(`Map ${mapId}: fog terrain count mismatch`);
  const terrains: TerrainType[] = [...fixed.filter((t): t is TerrainType => t !== null), ...pool, ...fogPool];
  const deal = (shuffled: TerrainType[], fogShuffled: TerrainType[]) =>
    fixed.map((t, i) => t ?? (fromFogPool[i] ? fogShuffled.pop()! : shuffled.pop()!));

  // Try many layouts and keep the fairest one. Hard rules: 6s and 8s never touch, and no terrain
  // gets more than its share of 6s and 8s. Then we score how evenly the dice odds (pips) are spread
  // across the five resources, and prefer boards where equal numbers don't sit side by side.
  const neighbors = board.tiles.map((t) => tileNeighbors(board, t.id));
  const isRed = (v: number) => v === 6 || v === 8;
  // Gold is always a 6: that 6 comes out of the pool first.
  const goldCount = terrains.filter((t) => t === 'gold').length;
  const free = [...def.numbers];
  for (let i = 0; i < goldCount; i++) {
    const at = free.indexOf(GOLD_NUMBER);
    if (at < 0) throw new Error(`Map ${mapId}: no ${GOLD_NUMBER} left for the Gold tile`);
    free.splice(at, 1);
  }
  // Maps with open regions (Gold Basin's four coasts) deal those tiles their own numbers.
  for (const n of def.openRegions?.allNumbers ?? []) {
    const at = free.indexOf(n);
    if (at < 0) throw new Error(`Map ${mapId}: open-region number ${n} is not in the numbers list`);
    free.splice(at, 1);
  }
  const regions = def.openRegions ? openGroups(board, letters) : [];
  const reds = free.filter(isRed);
  const nonReds = free.filter((v) => !isRed(v));
  const redKinds = terrains.filter((t) => t !== 'wasteland' && t !== 'gold');
  const producingKinds = [...new Set(redKinds)];
  // Each terrain's fair share of reds; a map with lots of one terrain (Mistwood's forests) allows more.
  const maxReds = (kind: TerrainType) =>
    Math.max(Math.ceil(reds.length / producingKinds.length), Math.ceil((reds.length * redKinds.filter((t) => t === kind).length) / redKinds.length));
  const totalPips = def.numbers.reduce((sum, n) => sum + pips(n), 0);
  const producingCount = terrains.filter((t) => t !== 'wasteland').length;
  if (def.numbers.length !== producingCount) throw new Error(`Map ${mapId}: number count mismatch`);

  let best: { terrains: TerrainType[]; numbers: (number | null)[]; score: number } | null = null;
  for (let attempt = 0, valid = 0; attempt < 5000 && valid < 300; attempt++) {
    const layout =
      fixed.some((t) => t !== null) || fogPool.length ? deal(rng.shuffle([...pool]), rng.shuffle([...fogPool])) : rng.shuffle([...terrains]);
    const numbers: (number | null)[] = layout.map(() => null);
    const producing = rng.shuffle(board.tiles.filter((t) => layout[t.id] !== 'wasteland').map((t) => t.id));

    // Gold's 6 goes on first, and keeps other 6s and 8s away from it.
    const goldTiles = goldCount ? producing.filter((t) => layout[t] === 'gold') : [];
    for (const t of goldTiles) numbers[t] = GOLD_NUMBER;
    const preset = [...goldTiles];
    if (def.openRegions && !dealRegions(def.openRegions, regions, layout, numbers, neighbors, rng, preset)) continue;

    // Place the reds on tiles that don't touch each other and spread them across terrains.
    const redCount: Partial<Record<TerrainType, number>> = {};
    const redTiles: number[] = [...preset];
    for (const t of producing) {
      if (redTiles.length === reds.length + preset.length) break;
      if (numbers[t] !== null || neighbors[t].some((n) => redTiles.includes(n))) continue;
      if (layout[t] === 'gold' || (redCount[layout[t]] ?? 0) >= maxReds(layout[t])) continue;
      redTiles.push(t);
      redCount[layout[t]] = (redCount[layout[t]] ?? 0) + 1;
    }
    if (redTiles.length < reds.length + preset.length) continue;
    redTiles.slice(preset.length).forEach((t, i) => (numbers[t] = reds[i]));
    const rest = rng.shuffle([...nonReds]);
    for (const t of producing) if (numbers[t] === null) numbers[t] = rest.pop()!;
    valid++;

    const score = boardScore(layout, numbers, neighbors, totalPips / producingCount);
    if (!best || score < best.score) best = { terrains: layout, numbers, score };
  }
  if (!best) throw new Error(`Map ${mapId}: could not place numbers`);
  board.tiles.forEach((tile) => {
    tile.terrain = best!.terrains[tile.id];
    tile.number = best!.numbers[tile.id];
  });

  placeHarbors(board, def, rng);
  return board;
}

/** The connected groups of open (`o`) tiles: Gold Basin's four coasts. */
function openGroups(board: Board, letters: string[]): number[][] {
  const open = new Set(letters.flatMap((ch, i) => (ch === 'o' ? [i] : [])));
  const groups: number[][] = [];
  const seen = new Set<number>();
  for (const start of open) {
    if (seen.has(start)) continue;
    const group = [start];
    seen.add(start);
    for (let i = 0; i < group.length; i++)
      for (const n of tileNeighbors(board, group[i])) if (open.has(n) && !seen.has(n)) seen.add(n), group.push(n);
    groups.push(group);
  }
  return groups;
}

/**
 * Deals each open region one of every terrain and number in `region`, then shares out what's left
 * of the open terrain and numbers one at a time, so every coast gets a similar mix.
 * Returns false if the 6s and 8s ended up touching (the caller tries another deal).
 */
function dealRegions(
  region: NonNullable<MapDef['openRegions']>,
  groups: number[][],
  layout: TerrainType[],
  numbers: (number | null)[],
  neighbors: number[][],
  rng: Rng,
  reds: number[],
): boolean {
  const take = (all: number[] | TerrainType[], base: (number | TerrainType)[], times: number) => {
    const left = [...all] as (number | TerrainType)[];
    for (let i = 0; i < times; i++) for (const b of base) left.splice(left.indexOf(b), 1);
    return rng.shuffle(left);
  };
  const openTerrain = groups.flat().map((t) => layout[t]);
  const extraTerrain = take(openTerrain, region.terrain, groups.length) as TerrainType[];
  const extraNumbers = take(region.allNumbers, region.numbers, groups.length) as number[];
  for (const group of groups) {
    const terrain = rng.shuffle([...region.terrain, ...extraTerrain.splice(0, group.length - region.terrain.length)]);
    group.forEach((t, i) => (layout[t] = terrain[i]));
    let nums: number[] = [];
    const want = [...region.numbers, ...extraNumbers.splice(0, group.length - region.numbers.length)];
    for (let tries = 0; ; tries++) {
      if (tries === 30) return false;
      nums = rng.shuffle([...want]);
      const red = group.filter((_, i) => nums[i] === 6 || nums[i] === 8);
      if (!red.some((t) => neighbors[t].some((n) => red.includes(n) || reds.includes(n)))) break;
    }
    group.forEach((t, i) => {
      numbers[t] = nums[i];
      if (nums[i] === 6 || nums[i] === 8) reds.push(t);
    });
  }
  return true;
}

function placeHarbors(board: Board, def: MapDef, rng: Rng) {
  let coastal = board.edges.filter((e) => e.tiles.length === 1);
  let chosen: { edge: Edge; resource: Resource | null }[];
  if (def.lakeHarbors) {
    // Lake maps: the outer coast and the lake shore get their own harbors. A lone island tile
    // (one with no land neighbours) gets none.
    coastal = coastal.filter((e) => tileNeighbors(board, e.tiles[0]).length > 0);
    const facesIn = (e: Edge) => {
      const t = board.tiles[e.tiles[0]];
      const mx = (board.vertices[e.a].x + board.vertices[e.b].x) / 2;
      const my = (board.vertices[e.a].y + board.vertices[e.b].y) / 2;
      return Math.hypot(mx, my) < Math.hypot(t.x, t.y);
    };
    chosen = [
      ...spreadHarbors(board, coastal.filter((e) => !facesIn(e)), def.harbors, rng),
      ...spreadHarbors(board, coastal.filter(facesIn), def.lakeHarbors, rng),
    ];
  } else if (def.harborsOnOpenCoast) {
    const letters = tileLetters(def);
    chosen = spreadHarbors(board, coastal.filter((e) => letters[e.tiles[0]] === 'o'), def.harbors, rng);
  } else chosen = spreadHarbors(board, coastal, def.harbors, rng);

  board.harbors = chosen.map(({ edge, resource }, i): Harbor => ({ id: i, resource, edge: edge.id }));
  for (const h of board.harbors) {
    const e = board.edges[h.edge];
    board.vertices[e.a].harbor = h.id;
    board.vertices[e.b].harbor = h.id;
  }
}

/** Spreads these harbors evenly round a stretch of coast, never two on one corner. */
export function spreadHarbors(board: Board, all: Edge[], harbors: (Resource | null)[], rng: Rng) {
  // A harbor always sits where two tiles meet: at least one of its corners touches two tiles.
  const coastal = all.filter((e) => board.vertices[e.a].tiles.length > 1 || board.vertices[e.b].tiles.length > 1);
  const angleOf = (e: Edge) => {
    const a = board.vertices[e.a];
    const b = board.vertices[e.b];
    return Math.atan2((a.y + b.y) / 2, (a.x + b.x) / 2);
  };
  coastal.sort((p, q) => angleOf(p) - angleOf(q));

  const types = rng.shuffle([...harbors]);
  const count = types.length;
  const step = coastal.length / count;
  const offset = rng.int(coastal.length);
  const used = new Set<number>();
  const chosen: Edge[] = [];
  for (let i = 0; i < count; i++) {
    let idx = Math.round(offset + i * step) % coastal.length;
    // Nudge forward until the edge does not share a corner with another harbor.
    for (let tries = 0; tries < coastal.length; tries++) {
      const e = coastal[idx];
      if (!used.has(e.a) && !used.has(e.b) && !chosen.includes(e)) break;
      idx = (idx + 1) % coastal.length;
    }
    const e = coastal[idx];
    chosen.push(e);
    used.add(e.a);
    used.add(e.b);
  }
  return chosen.map((edge, i) => ({ edge, resource: types[i] }));
}

/**
 * The same map again, but with its fogged tiles dealt again among themselves (each tile keeps its
 * number, so Gold stays a 6), so players who saw them at the end of the last game don't know where
 * anything is. 6s and 8s still never touch.
 */
export function redealFog(board: Board, fog: number[], rng: Rng): Board {
  const out = structuredClone(board);
  if (fog.length < 2) return out;
  const neighbors = out.tiles.map((t) => tileNeighbors(out, t.id));
  const isRed = (n: number | null) => n === 6 || n === 8;
  const pairs = fog.map((t) => ({ terrain: board.tiles[t].terrain, number: board.tiles[t].number }));
  const clashes = (t: number) => isRed(out.tiles[t].number) && neighbors[t].some((n) => isRed(out.tiles[n].number));
  for (let tries = 0; tries < 100; tries++) {
    const deal = rng.shuffle([...pairs]);
    fog.forEach((t, i) => Object.assign(out.tiles[t], deal[i]));
    // Move a clashing 6/8 to a fogged tile with no red neighbour, a few times, before dealing again.
    for (let step = 0; step < 40; step++) {
      const bad = fog.filter(clashes);
      if (!bad.length) return out;
      const t = bad[rng.int(bad.length)];
      const spots = fog.filter((u) => !isRed(out.tiles[u].number) && !neighbors[u].some((n) => n !== t && isRed(out.tiles[n].number)));
      if (!spots.length) break;
      const u = spots[rng.int(spots.length)];
      const a = { terrain: out.tiles[t].terrain, number: out.tiles[t].number };
      Object.assign(out.tiles[t], { terrain: out.tiles[u].terrain, number: out.tiles[u].number });
      Object.assign(out.tiles[u], a);
    }
  }
  return structuredClone(board);
}

// Board geometry and random board generation.

import { MAPS, type MapDef } from './maps';
import { Rng } from './rng';
import type { Board, Edge, Harbor, MapId, TerrainType, Tile, Vertex } from './types';

const SQRT3 = Math.sqrt(3);
const key = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;

/** Builds the tile/vertex/edge graph for a map layout, with all tiles still blank. */
export function buildGeometry(def: MapDef): Board {
  const tiles: Tile[] = [];
  const vertices: Vertex[] = [];
  const edges: Edge[] = [];
  const vertexByKey = new Map<string, number>();
  const edgeByKey = new Map<string, number>();
  const midRow = (def.rows.length - 1) / 2;

  def.rows.forEach((width, row) => {
    for (let col = 0; col < width; col++) {
      const x = (col - (width - 1) / 2) * SQRT3;
      const y = (row - midRow) * 1.5;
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
  });

  return { mapId: def.id, tiles, vertices, edges, harbors: [] };
}

export function tileNeighbors(board: Board, tileId: number): number[] {
  const out = new Set<number>();
  for (const e of board.tiles[tileId].edges) for (const t of board.edges[e].tiles) if (t !== tileId) out.add(t);
  return [...out];
}

function numbersOk(board: Board, strict: boolean): boolean {
  for (const tile of board.tiles) {
    if (tile.number === null) continue;
    for (const n of tileNeighbors(board, tile.id)) {
      const other = board.tiles[n].number;
      if (other === null) continue;
      const red = (v: number) => v === 6 || v === 8;
      if (red(tile.number) && red(other)) return false;
      if (strict && tile.number === other) return false;
    }
  }
  return true;
}

/** Generates a random, fair board for the given map. */
export function generateBoard(mapId: MapId, rng: Rng): Board {
  const def = MAPS[mapId];
  const board = buildGeometry(def);

  const terrains: TerrainType[] = [];
  for (const [t, n] of Object.entries(def.terrain)) for (let i = 0; i < (n ?? 0); i++) terrains.push(t as TerrainType);
  if (terrains.length !== board.tiles.length) throw new Error(`Map ${mapId}: terrain count mismatch`);

  // Red numbers (6 and 8) are placed first so they never touch; the rest are shuffled in.
  // We also try to avoid the same number on neighbouring tiles, giving up on that after a while.
  const isRed = (v: number) => v === 6 || v === 8;
  for (let attempt = 0; attempt < 3000; attempt++) {
    rng.shuffle(terrains);
    board.tiles.forEach((tile, i) => {
      tile.terrain = terrains[i];
      tile.number = null;
    });
    const producing = rng.shuffle(board.tiles.filter((t) => t.terrain !== 'wasteland'));
    const reds = def.numbers.filter(isRed);
    const others = rng.shuffle(def.numbers.filter((v) => !isRed(v)));
    const redTiles: Tile[] = [];
    for (const t of producing) {
      if (redTiles.length === reds.length) break;
      if (tileNeighbors(board, t.id).some((n) => redTiles.some((r) => r.id === n))) continue;
      redTiles.push(t);
    }
    if (redTiles.length < reds.length) continue;
    redTiles.forEach((t, i) => (t.number = reds[i]));
    for (const t of producing) if (t.number === null) t.number = others.pop()!;
    if (numbersOk(board, attempt < 2000)) break;
  }

  placeHarbors(board, def, rng);
  return board;
}

function placeHarbors(board: Board, def: MapDef, rng: Rng) {
  const coastal = board.edges.filter((e) => e.tiles.length === 1);
  const angleOf = (e: Edge) => {
    const a = board.vertices[e.a];
    const b = board.vertices[e.b];
    return Math.atan2((a.y + b.y) / 2, (a.x + b.x) / 2);
  };
  coastal.sort((p, q) => angleOf(p) - angleOf(q));

  const types = rng.shuffle([...def.harbors]);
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

  board.harbors = chosen.map((e, i): Harbor => ({ id: i, resource: types[i], edge: e.id }));
  for (const h of board.harbors) {
    const e = board.edges[h.edge];
    board.vertices[e.a].harbor = h.id;
    board.vertices[e.b].harbor = h.id;
  }
}

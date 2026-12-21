// Map maker maps and the catch-up card: share codes, the checks, and whole bot games on painted maps.

import { describe, expect, it } from 'vitest';
import { actingPlayers, applyAction, autoAct, createGame, legalVillageSpots } from '../shared/engine';
import {
  GRID,
  checkCustom,
  customGeometry,
  decodeCustom,
  encodeCustom,
  fromLayout,
  generateCustomBoard,
  harborSpots,
  landCells,
  newCustomMap,
  type CustomMap,
} from '../shared/customMap';
import { FIXED_TILES, MAPS, tileCentres } from '../shared/maps';
import { Rng } from '../shared/rng';
import { DEFAULT_SETTINGS, RESOURCES, countTotal, type GameSettings, type GameState } from '../shared/types';
import { botAction } from './bot';
import { clampSettings } from './rooms';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
const settings = (over: Partial<GameSettings> = {}): GameSettings => ({ ...DEFAULT_SETTINGS, ...over });

/** Small Isle's shape with a painted desert in the middle, a fixed 8 and a fogged corner. */
function sample(): CustomMap {
  const m = fromLayout(MAPS.smallIsle.layout, FIXED_TILES);
  m.name = 'Test Isle';
  const land = landCells(m);
  land[9].cell.terrain = 'wasteland';
  land[0].cell.terrain = 'gold';
  land[0].cell.fog = true;
  land[5].cell.number = 8;
  land[5].cell.terrain = 'mountain';
  return m;
}

function playOut(s: GameState, maxSteps = 60000): GameState {
  let now = 1000;
  for (let i = 0; i < maxSteps && s.phase !== 'ended'; i++) {
    let moved = false;
    for (const id of actingPlayers(s)) {
      const a = botAction(s, id, 'normal');
      if (!a) continue;
      try {
        s = applyAction(s, id, a, now);
        moved = true;
        break;
      } catch {
        /* the bot tried something illegal; let the timer move on */
      }
    }
    if (!moved) s = autoAct(s, now);
    now += 1000;
  }
  return s;
}

describe('map maker maps', () => {
  it('starting from a built-in map keeps its exact shape', () => {
    for (const id of ['smallIsle', 'lagoon', 'serpent', 'mistwood', 'goldBasin', 'desertCoves'] as const) {
      const m = fromLayout(MAPS[id].layout, FIXED_TILES);
      const ours = customGeometry(m);
      const theirs = tileCentres(MAPS[id]);
      expect(ours.tiles.length, id).toBe(theirs.length);
      // Same shape: every tile's offset from the first one matches.
      ours.tiles.forEach((t, i) => {
        expect(t.x - ours.tiles[0].x, `${id} x ${i}`).toBeCloseTo(theirs[i].x - theirs[0].x);
        expect(t.y - ours.tiles[0].y, `${id} y ${i}`).toBeCloseTo(theirs[i].y - theirs[0].y);
      });
    }
  });

  it('share codes are short and read back the same map', () => {
    const m = sample();
    const geo = customGeometry(m);
    const spot = harborSpots(geo)[0];
    const at = landCells(m)[spot.tiles[0]];
    m.harbors = [{ row: at.row, col: at.col, side: geo.tiles[spot.tiles[0]].edges.indexOf(spot.id), resource: 'ore' }];
    const code = encodeCustom(m);
    expect(code.length).toBeLessThan(80);
    const back = decodeCustom(code)!;
    expect(back.name).toBe('Test Isle');
    expect(back.cells).toEqual(m.cells);
    expect(back.harbors).toEqual(m.harbors);
    expect(encodeCustom(back)).toBe(code);
  });

  it('refuses broken codes', () => {
    for (const bad of ['', 'hello', 'T1.', 'T1.!!!!', 'T1.AAAA', `T1.${'A'.repeat(2000)}`]) expect(decodeCustom(bad)).toBeNull();
  });

  it('lists what keeps a map from being played', () => {
    const m = newCustomMap();
    expect(checkCustom(m).join(' ')).toMatch(/at least 9/);
    m.cells[2][2] = { terrain: 'random', fog: false, number: null };
    m.cells[8][8] = { terrain: 'random', fog: false, number: null };
    expect(checkCustom(m).join(' ')).toMatch(/desert/);
    const ok = sample();
    expect(checkCustom(ok)).toEqual([]);
    ok.maxPlayers = 8;
    expect(checkCustom(ok).join(' ')).toMatch(/up to 4 players/);
    // Two islands don't join up.
    const split = sample();
    split.cells[GRID.rows - 1][GRID.cols - 1] = { terrain: 'random', fog: false, number: null };
    expect(checkCustom(split).join(' ')).toMatch(/join up/);
  });

  it('deals a fair board that keeps every painted tile, number and harbor', () => {
    const m = sample();
    const geo = customGeometry(m);
    const spot = harborSpots(geo)[3];
    const at = landCells(m)[spot.tiles[0]];
    m.harbors = [{ row: at.row, col: at.col, side: geo.tiles[spot.tiles[0]].edges.indexOf(spot.id), resource: 'wool' }];
    for (let seed = 1; seed < 20; seed++) {
      const b = generateCustomBoard(m, new Rng(seed));
      expect(b.mapId).toBe('custom');
      expect(b.mapName).toBe('Test Isle');
      expect(b.tiles[9]).toMatchObject({ terrain: 'wasteland', number: null });
      expect(b.tiles[0]).toMatchObject({ terrain: 'gold', number: 6 });
      expect(b.tiles[5]).toMatchObject({ terrain: 'mountain', number: 8 });
      expect(b.harbors).toEqual([{ id: 0, resource: 'wool', edge: spot.id }]);
      for (const t of b.tiles) if (t.terrain !== 'wasteland') expect(t.number).not.toBeNull();
      // Every resource shows up.
      for (const kind of ['forest', 'hills', 'pasture', 'field', 'mountain']) expect(b.tiles.some((t) => t.terrain === kind), kind).toBe(true);
    }
  });

  it('spreads harbors round the coast when none are painted', () => {
    const b = generateCustomBoard(sample(), new Rng(4));
    expect(b.harbors).toHaveLength(MAPS.smallIsle.harbors.length);
  });

  it('plays whole bot games from the share code, fog and all', () => {
    const code = encodeCustom(sample());
    const set = clampSettings({ ...DEFAULT_SETTINGS, mapId: 'custom', customMap: code });
    expect(set).toMatchObject({ mapId: 'custom', customMap: code });
    for (const seed of [1, 2, 3]) {
      const s = createGame(people(3), set, seed, 0);
      expect(s.board.mapName).toBe('Test Isle');
      expect(s.fog).toEqual([0]);
      expect(s.startFog).toEqual([0]);
      const end = playOut(s);
      expect(end.phase, `seed ${seed}`).toBe('ended');
      for (const r of RESOURCES) expect(end.bank[r] + end.players.reduce((n, p) => n + p.hand[r], 0)).toBe(MAPS.smallIsle.resourceCardsEach);
    }
  });

  it('keeps opening Villages off the fogged tiles', () => {
    const s = createGame(people(3), settings({ mapId: 'custom', customMap: encodeCustom(sample()) }), 5, 0);
    for (const v of legalVillageSpots(s, s.players[0].id)) expect(s.board.vertices[v].tiles).not.toContain(0);
  });

  it('refuses to start a map that the checks fail, and a lobby code that does not read', () => {
    const tooMany = sample();
    tooMany.maxPlayers = 8;
    expect(() => createGame(people(3), settings({ mapId: 'custom', customMap: encodeCustom(tooMany) }), 1, 0)).toThrow(/map code/);
    expect(clampSettings({ mapId: 'custom', customMap: 'nonsense' }).mapId).toBe('auto');
  });
});

describe('catch-up card', () => {
  const opened = (n: number, over: Partial<GameSettings> = {}) => {
    let s = createGame(people(n), settings({ maxPlayers: n, ...over }), 7, 0);
    while (s.phase === 'setup') s = autoAct(s, 1000);
    return s;
  };

  it('gives the last to place 1 card of their choice in games of 5 or more', () => {
    const s = opened(5);
    const last = s.players[4];
    expect(s.catchUp).toBe(last.id);
    expect(s.pendingGold?.[last.id]).toBe(1);
    const before = countTotal(last.hand);
    const after = applyAction(s, last.id, { type: 'takeGold', resource: 'ore' }, 2000);
    expect(countTotal(after.players[4].hand)).toBe(before + 1);
    expect(after.catchUp).toBeNull();
    expect(after.log.at(-1)?.text).toMatch(/catch-up card/);
  });

  it('is settled at the first roll if they never pick', () => {
    const s = opened(6);
    const last = s.players[5];
    const before = countTotal(last.hand);
    const rolled = applyAction(s, s.players[0].id, { type: 'rollDice' }, 2000);
    expect(rolled.pendingGold?.[last.id] ?? 0).toBe(0);
    expect(countTotal(rolled.players[5].hand)).toBeGreaterThanOrEqual(before + 1);
  });

  it('is not given with 4 players or when the host turns it off', () => {
    expect(opened(4).catchUp).toBeUndefined();
    expect(opened(5, { catchUpCard: false }).catchUp).toBeUndefined();
  });
});

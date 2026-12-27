import { describe, expect, it } from 'vitest';
import { tileNeighbors } from './board';
import { applyAction, autoAct, createGame, fogAtRoad, legalRaiderTiles, legalRoadSpots, legalVillageSpots, viewFor } from './engine';
import { openRoads } from './guildCards';
import { DEFAULT_SETTINGS, RESOURCES, TERRAIN_RESOURCE, countTotal, type GameSettings, type GameState } from './types';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
const settings = (over: Partial<GameSettings> = {}): GameSettings => ({ ...DEFAULT_SETTINGS, ...over });
const mistwood = (seed = 3) => createGame(people(4), settings({ mapId: 'mistwood', balancedDice: true }), seed, 0);

function finishSetup(s: GameState): GameState {
  while (s.phase === 'setup') s = autoAct(s, 1000);
  return s;
}

/** Rolls exactly this total for the current player. */
function rollTotal(s: GameState, total: number): GameState {
  const a = Math.max(1, total - 6);
  return applyAction({ ...s, diceDeck: [a * 10 + (total - a)] }, s.players[s.current].id, { type: 'rollDice' }, 2000);
}

describe('Mistwood (fog of war)', () => {
  it('starts with only the forests and the desert island in view', () => {
    const s = mistwood();
    expect(s.fog).toHaveLength(30);
    const seen = s.board.tiles.filter((t) => !s.fog!.includes(t.id));
    expect(seen.filter((t) => t.terrain === 'forest')).toHaveLength(24);
    expect(seen.filter((t) => t.terrain === 'wasteland')).toHaveLength(1);
    expect(s.fog).not.toContain(s.raiderTile);
  });

  it('keeps fogged tiles secret from every player until the game ends', () => {
    const s = mistwood();
    const v = viewFor(s, s.players[0].id);
    for (const t of s.fog!) expect(v.board.tiles[t]).toMatchObject({ terrain: 'wasteland', number: null });
    // The hidden tiles hold a real mix, gold included.
    const hidden = s.fog!.map((t) => s.board.tiles[t].terrain);
    expect(hidden.filter((t) => t === 'gold')).toHaveLength(1);
    expect(hidden.filter((t) => t === 'hills')).toHaveLength(7);
    expect(hidden).not.toContain('forest');
    const ended = viewFor({ ...s, phase: 'ended' }, s.players[0].id);
    for (const t of s.fog!) expect(ended.board.tiles[t].terrain).toBe(s.board.tiles[t].terrain);
  });

  it('only lets opening villages go next to a tile you can see', () => {
    const s = mistwood();
    const spots = legalVillageSpots(s, s.players[0].id);
    expect(spots.length).toBeGreaterThan(20);
    for (const v of spots)
      expect(s.board.vertices[v].tiles.some((t) => !s.fog!.includes(t) && s.board.tiles[t].number !== null)).toBe(true);
  });

  it('only lets opening villages sit on tiles in view from the start, never touching fog', () => {
    let s = mistwood();
    for (const v of legalVillageSpots(s, s.players[0].id)) for (const t of s.board.vertices[v].tiles) expect(s.fog).not.toContain(t);
    s = finishSetup(s);
    expect(s.phase).toBe('roll');
  });

  it('has room for 8 players to open', () => {
    const s = finishSetup(createGame(people(8), settings({ mapId: 'mistwood' }), 9, 0));
    expect(s.phase).toBe('roll');
    expect(Object.values(s.buildings)).toHaveLength(16);
  });

  it('uncovers the tiles a new road touches and pays a card for each', () => {
    let s = finishSetup(mistwood());
    const me = s.players[s.current];
    // Give the current player a village beside the fog and the cards for a road into it.
    const e = s.board.edges.find((x) => x.tiles.some((t) => s.fog!.includes(t)) && [x.a, x.b].every((v) => !s.buildings[v] && !Object.keys(s.buildings).some((b) => s.board.vertices[v].neighbors.includes(+b))) && !s.roads[x.id])!;
    s = { ...s, phase: 'main', buildings: { ...s.buildings, [e.a]: { owner: me.id, kind: 'village' } } };
    s.players[s.current].hand = { ...s.players[s.current].hand, timber: 1, clay: 1 };
    const before = countTotal(s.players[s.current].hand) - 2;
    const hidden = fogAtRoad(s, e.id);
    s = applyAction(s, me.id, { type: 'buildRoad', edge: e.id }, 2000);
    for (const t of hidden) expect(s.fog).not.toContain(t);
    const paying = hidden.filter((t) => !['wasteland', 'gold'].includes(s.board.tiles[t].terrain)).length;
    expect(countTotal(s.players[s.current].hand)).toBe(before + paying);
    expect(s.log.some((l) => l.text.includes('uncovers'))).toBe(true);
  });

  it('uncovers a tile the road only touches at a corner, and pays a card for it', () => {
    let s = finishSetup(mistwood());
    const me = s.players[s.current];
    // Every tile beside the road is in view; one of its ends points at a fogged tile.
    const e = s.board.edges.find(
      (x) =>
        !s.roads[x.id] &&
        [x.a, x.b].every((v) => !s.buildings[v]) &&
        x.tiles.every((t) => !s.fog!.includes(t)) &&
        [x.a, x.b].some((v) => s.board.vertices[v].tiles.some((t) => s.fog!.includes(t) && TERRAIN_RESOURCE[s.board.tiles[t].terrain])),
    )!;
    const corner = [e.a, e.b].flatMap((v) => s.board.vertices[v].tiles).filter((t) => s.fog!.includes(t));
    const fogBefore = s.fog!.length;
    s = { ...s, phase: 'main', buildings: { ...s.buildings, [e.a]: { owner: me.id, kind: 'village' } } };
    s.players[s.current].hand = { timber: 1, clay: 1, wool: 0, grain: 0, ore: 0 };
    s = applyAction(s, me.id, { type: 'buildRoad', edge: e.id }, 2000);
    expect(s.fog).toHaveLength(fogBefore - corner.length);
    for (const t of corner) expect(s.fog).not.toContain(t);
    const paying = corner.filter((t) => TERRAIN_RESOURCE[s.board.tiles[t].terrain]).length;
    expect(countTotal(s.players[s.current].hand)).toBe(paying);
  });

  it('uncovers both tiles when two fogged tiles share the corner a road reaches', () => {
    let s = finishSetup(mistwood());
    const me = s.players[s.current];
    const foggedAt = (v: number) => s.board.vertices[v].tiles.filter((t) => s.fog!.includes(t));
    // At least one end is a corner shared by two fogged tiles.
    const e = s.board.edges.find(
      (x) => !s.roads[x.id] && [x.a, x.b].every((v) => !s.buildings[v]) && [x.a, x.b].some((v) => foggedAt(v).length >= 2),
    )!;
    const both = [...new Set([...foggedAt(e.a), ...foggedAt(e.b)])];
    expect(both.length).toBeGreaterThanOrEqual(2);
    s = { ...s, phase: 'main', buildings: { ...s.buildings, [e.a]: { owner: me.id, kind: 'village' } } };
    s.players[s.current].hand = { timber: 1, clay: 1, wool: 0, grain: 0, ore: 0 };
    s = applyAction(s, me.id, { type: 'buildRoad', edge: e.id }, 2000);
    for (const t of both) expect(s.fog).not.toContain(t);
  });

  it('uncovers fog when the Envoy moves a road there', () => {
    let s = finishSetup(createGame(people(4), settings({ mapId: 'mistwood', mode: 'frontier', pointsToWin: 13 }), 3, 0));
    const me = s.players[s.current];
    s.phase = 'main';
    s.hasRolled = true;
    s.players[s.current].frontier!.cards!.push('envoy');
    const from = openRoads(s).find((x) => s.roads[x] === me.id)!;
    const v = s.board.vertices.find((x) => !s.buildings[x.id] && x.edges.every((n) => s.roads[n] === undefined) && x.edges.some((n) => fogAtRoad(s, n).length))!;
    s = { ...s, buildings: { ...s.buildings, [v.id]: { owner: me.id, kind: 'village' } } };
    const to = legalRoadSpots(s, me.id).find((x) => v.edges.includes(x) && fogAtRoad(s, x).length)!;
    const hidden = fogAtRoad(s, to);
    s = applyAction(s, me.id, { type: 'playGuildCard', card: 'envoy', edge: from, rebuild: to }, 2000);
    expect(s.roads[to]).toBe(me.id);
    for (const t of hidden) expect(s.fog).not.toContain(t);
  });

  it('fogged tiles produce nothing and the Raider cannot go there', () => {
    let s = finishSetup(mistwood());
    const fogged = s.fog!.find((t) => TERRAIN_RESOURCE[s.board.tiles[t].terrain] && s.board.tiles[t].number !== null)!;
    const tile = s.board.tiles[fogged];
    const r = TERRAIN_RESOURCE[tile.terrain]!;
    // Put a village on the fogged tile by hand and roll its number: it pays only once uncovered.
    const v = tile.vertices[0];
    s = { ...s, buildings: { ...s.buildings, [v]: { owner: s.players[1].id, kind: 'village' } } };
    const hidden = rollTotal(s, tile.number!);
    const shown = rollTotal({ ...s, fog: s.fog!.filter((t) => t !== fogged) }, tile.number!);
    expect(shown.players[1].hand[r]).toBe(hidden.players[1].hand[r] + 1);
    s = { ...s, phase: 'moveRaider' };
    expect(legalRaiderTiles(s).some((t) => s.fog!.includes(t))).toBe(false);
  });

  it('plays a whole opening with bots on the fog map', () => {
    const s = finishSetup(mistwood(11));
    expect(s.phase).toBe('roll');
    expect(Object.keys(s.roads)).toHaveLength(8);
    expect(s.fog!.length).toBeLessThanOrEqual(30);
  });

  it('plays in Frontier too: fog pays nothing, Gold pays cards of choice', () => {
    let s = createGame(people(4), settings({ mapId: 'mistwood', mode: 'frontier', pointsToWin: 13, balancedDice: true }), 1, 0);
    s = finishSetup(s);
    expect(s.phase).toBe('roll');
    // A fogged tile with a village pays nothing; once uncovered it pays.
    const fogged = s.fog!.find((t) => TERRAIN_RESOURCE[s.board.tiles[t].terrain] && s.board.tiles[t].number !== null && s.board.tiles[t].number !== 7)!;
    const tile = s.board.tiles[fogged];
    const r = TERRAIN_RESOURCE[tile.terrain]!;
    const v = tile.vertices.find((x) => !s.buildings[x])!;
    s = { ...s, buildings: { ...s.buildings, [v]: { owner: s.players[1].id, kind: 'village' } } };
    const hidden = rollTotal(s, tile.number!);
    const shown = rollTotal({ ...s, fog: s.fog!.filter((t) => t !== fogged) }, tile.number!);
    expect(shown.players[1].hand[r]).toBeGreaterThan(hidden.players[1].hand[r]);
    // Gold, once in view, owes the player a card of their choice.
    const gold = s.board.tiles.find((t) => t.terrain === 'gold')!;
    const gv = gold.vertices.find((x) => !s.buildings[x])!;
    const g = { ...s, fog: s.fog!.filter((t) => t !== gold.id), buildings: { ...s.buildings, [gv]: { owner: s.players[2].id, kind: 'town' as const } } };
    const paid = rollTotal(g, 6);
    expect(paid.pendingGold?.[s.players[2].id]).toBeGreaterThanOrEqual(2);
  });
});

describe('Gold Rush', () => {
  it('hides the Gold tile somewhere in the fog patch in the middle', () => {
    const spots = new Set<number>();
    for (let seed = 1; seed < 40; seed++) {
      const s = createGame(people(4), settings({ mapId: 'goldRush' }), seed, 0);
      expect(s.fog).toHaveLength(7);
      const gold = s.board.tiles.find((t) => t.terrain === 'gold')!;
      expect(s.fog).toContain(gold.id);
      expect(viewFor(s, s.players[0].id).board.tiles.some((t) => t.terrain === 'gold')).toBe(false);
      spots.add(gold.id);
    }
    // Not always the same tile.
    expect(spots.size).toBeGreaterThan(3);
  });
});

describe('Gold Basin', () => {
  it('keeps the basin in fog, the Gold tile in view, ore in the basin and harbors on the green coasts', () => {
    for (let seed = 1; seed < 15; seed++) {
      const s = createGame(people(6), settings({ mapId: 'goldBasin' }), seed, 0);
      expect(s.fog).toHaveLength(36);
      const gold = s.board.tiles.find((t) => t.terrain === 'gold')!;
      expect(s.fog).not.toContain(gold.id);
      expect(s.board.tiles.filter((t) => t.terrain === 'wasteland')).toHaveLength(14);
      for (const t of s.board.tiles) if (t.terrain === 'mountain') expect(s.fog).toContain(t.id);
      expect(s.board.harbors).toHaveLength(12);
      for (const h of s.board.harbors) {
        const tile = s.board.tiles[s.board.edges[h.edge].tiles[0]];
        expect(s.fog).not.toContain(tile.id);
        expect(['wasteland', 'gold']).not.toContain(tile.terrain);
      }
      // Each coast: one of every resource but ore, and 4, 5, 9, 10 plus a 6 or 8.
      const open = s.board.tiles.filter((t) => !s.fog!.includes(t.id) && t.terrain !== 'wasteland' && t.terrain !== 'gold');
      expect(open).toHaveLength(20);
      const coasts = [open.filter((t) => t.x < 0 && t.y < 0), open.filter((t) => t.x < 0 && t.y > 0), open.filter((t) => t.x > 0 && t.y < 0), open.filter((t) => t.x > 0 && t.y > 0)];
      for (const coast of coasts) {
        expect(coast).toHaveLength(5);
        for (const r of ['forest', 'hills', 'pasture', 'field']) expect(coast.map((t) => t.terrain)).toContain(r);
        const nums = coast.map((t) => t.number!).sort((a, b) => a - b);
        expect(nums.filter((n) => n !== 6 && n !== 8)).toEqual([4, 5, 9, 10]);
      }
      expect(finishSetup(s).phase).toBe('roll');
    }
  });
});

describe('Gold', () => {
  const goldGame = (seed = 5) => {
    let s = createGame(people(4), settings({ mapId: 'goldRush', balancedDice: true }), seed, 0);
    s = { ...finishSetup(s), fog: [] }; // as if the Gold tile had been uncovered
    const gold = s.board.tiles.find((t) => t.terrain === 'gold')!;
    // Hand a village on the gold tile to player 1 (whoever owns the corner now, it's theirs for the test).
    const v = gold.vertices.find((x) => !s.buildings[x]) ?? gold.vertices[0];
    s = { ...s, buildings: { ...s.buildings, [v]: { owner: s.players[1].id, kind: 'village' } }, raiderTile: s.board.tiles.find((t) => t.terrain === 'wasteland')!.id };
    return { s, gold };
  };

  it('is always a 6, with no other 6 or 8 next to it', () => {
    for (const mapId of ['goldRush', 'mistwood', 'goldBasin'] as const)
      for (let seed = 1; seed < 20; seed++) {
        const s = createGame(people(mapId === 'goldBasin' ? 5 : 4), settings({ mapId }), seed, 0);
        const gold = s.board.tiles.find((t) => t.terrain === 'gold')!;
        expect(gold.number).toBe(6);
        for (const n of tileNeighbors(s.board, gold.id)) expect([6, 8]).not.toContain(s.board.tiles[n].number);
      }
  });

  it('pays a card of your choice, which you pick without holding up the turn', () => {
    const { s: start, gold } = goldGame();
    let s = rollTotal(start, gold.number!);
    const p1 = s.players[1].id;
    expect(s.pendingGold?.[p1]).toBeGreaterThanOrEqual(1);
    expect(s.phase).toBe('main');
    const owed = s.pendingGold![p1];
    const ore = s.players[1].hand.ore;
    s = applyAction(s, p1, { type: 'takeGold', resource: 'ore' }, 3000);
    expect(s.players[1].hand.ore).toBe(ore + 1);
    expect(s.pendingGold?.[p1] ?? 0).toBe(owed - 1);
    expect(() => applyAction({ ...s, pendingGold: {} }, p1, { type: 'takeGold', resource: 'ore' }, 3000)).toThrow();
  });

  it('gives what the bank has most of to anyone who has not picked by the next roll', () => {
    const { s: start, gold } = goldGame();
    let s = rollTotal(start, gold.number!);
    const p1 = s.players[1].id;
    const cards = countTotal(s.players[1].hand);
    const owed = s.pendingGold![p1];
    s = applyAction(s, s.players[s.current].id, { type: 'endTurn' }, 3000);
    s = rollTotal(s, 2);
    expect(s.pendingGold?.[p1] ?? 0).toBe(0);
    expect(countTotal(s.players[1].hand)).toBeGreaterThanOrEqual(cards + owed);
  });

  it('keeps the number of cards in the game constant', () => {
    const { s: start, gold } = goldGame();
    const total = (g: GameState) => RESOURCES.reduce((n, r) => n + g.bank[r], 0) + g.players.reduce((n, p) => n + countTotal(p.hand), 0);
    const before = total(start);
    let s = rollTotal(start, gold.number!);
    s = applyAction(s, s.players[1].id, { type: 'takeGold', resource: 'wool' }, 3000);
    expect(total(s)).toBe(before);
  });
});

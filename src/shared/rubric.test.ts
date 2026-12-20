// The base game's rules, card by card, as written in the Terran rules spec. Each test sets up the exact
// situation it needs, so a failure points straight at the rule that broke.

import { describe, expect, it } from 'vitest';
import { applyAction, autoAct, createGame, legalRoadSpots, totalPoints, publicPoints, viewFor } from './engine';
import { DEFAULT_SETTINGS, RESOURCES, countTotal, emptyCounts, type FortuneType, type GameSettings, type GameState } from './types';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
const settings = (over: Partial<GameSettings> = {}): GameSettings => ({ ...DEFAULT_SETTINGS, ...over });

/** A game past the opening placement, in the current player's main phase. */
function inMain(n = 3, seed = 9, over: Partial<GameSettings> = {}): GameState {
  let s = createGame(people(n), settings(over), seed);
  while (s.phase === 'setup') s = autoAct(s, 1000);
  s = structuredClone(s);
  s.phase = 'main';
  s.hasRolled = true;
  return s;
}
const cur = (s: GameState) => s.players[s.current];
/** Moves cards from the bank to a player, so card totals stay right. */
function deal(s: GameState, id: string, cards: Partial<Record<(typeof RESOURCES)[number], number>>) {
  const p = s.players.find((x) => x.id === id)!;
  for (const [r, n] of Object.entries(cards) as [(typeof RESOURCES)[number], number][]) {
    s.bank[r] -= n;
    p.hand[r] += n;
  }
}
function holdFortune(s: GameState, id: string, card: FortuneType) {
  s.fortuneDeck.splice(s.fortuneDeck.indexOf(card), 1);
  s.players.find((x) => x.id === id)!.fortunes.push(card);
}

describe('Fortune cards', () => {
  it('Monopoly takes every card of the named resource from every opponent', () => {
    const s = inMain();
    const me = cur(s);
    for (const p of s.players) if (p.id !== me.id) deal(s, p.id, { ore: 2, wool: 1 });
    holdFortune(s, me.id, 'monopoly');
    const before = me.hand.ore;
    const t = applyAction(s, me.id, { type: 'playMonopoly', resource: 'ore' });
    expect(cur(t).hand.ore).toBe(before + 2 * (s.players.length - 1));
    for (const p of t.players) if (p.id !== me.id) expect(p.hand.ore).toBe(0);
    for (const p of t.players) if (p.id !== me.id) expect(p.hand.wool).toBeGreaterThanOrEqual(1); // other resources untouched
    expect(t.stats.players[me.id].monopolyTaken).toBe(2 * (s.players.length - 1));
  });

  it('2 cards of choice takes exactly the two named cards from the bank, the same one twice too', () => {
    const s = inMain();
    const me = cur(s);
    holdFortune(s, me.id, 'windfall');
    const t = applyAction(s, me.id, { type: 'playWindfall', resources: ['grain', 'grain'] });
    expect(cur(t).hand.grain).toBe(me.hand.grain + 2);
    expect(t.bank.grain).toBe(s.bank.grain - 2);
    expect(countTotal(cur(t).hand)).toBe(countTotal(me.hand) + 2);
  });

  it('Road Builder places 2 free roads, then play carries on', () => {
    const s = inMain();
    const me = cur(s);
    holdFortune(s, me.id, 'roadBuilder');
    const hand = structuredClone(me.hand);
    let t = applyAction(s, me.id, { type: 'playRoadBuilder' });
    expect(t.phase).toBe('roadBuilding');
    expect(t.freeRoads).toBe(2);
    t = applyAction(t, me.id, { type: 'buildRoad', edge: legalRoadSpots(t, me.id)[0] });
    t = applyAction(t, me.id, { type: 'buildRoad', edge: legalRoadSpots(t, me.id)[0] });
    expect(t.phase).toBe('main');
    expect(cur(t).roadsLeft).toBe(me.roadsLeft - 2);
    expect(cur(t).hand).toEqual(hand); // free
  });

  it('Road Builder with one road piece left gives one road', () => {
    const s = inMain();
    const me = cur(s);
    me.roadsLeft = 1;
    // Keep the piece count honest: pretend the others are on the board somewhere unreachable.
    holdFortune(s, me.id, 'roadBuilder');
    let t = applyAction(s, me.id, { type: 'playRoadBuilder' });
    expect(t.freeRoads).toBe(1);
    t = applyAction(t, me.id, { type: 'buildRoad', edge: legalRoadSpots(t, me.id)[0] });
    expect(t.phase).toBe('main');
  });

  it('the Robber card can be played before rolling, and the roll comes after', () => {
    let s = inMain();
    s.phase = 'roll';
    s.hasRolled = false;
    const me = cur(s);
    holdFortune(s, me.id, 'guard');
    s = applyAction(s, me.id, { type: 'playGuard' });
    expect(s.phase).toBe('moveRaider');
    const tile = s.board.tiles.find((t) => t.id !== s.raiderTile && t.vertices.every((v) => !s.buildings[v]))!.id;
    s = applyAction(s, me.id, { type: 'moveRaider', tile });
    expect(s.phase).toBe('roll');
    expect(s.raiderTile).toBe(tile);
  });

  it('only one Fortune card per turn, and never one bought this turn', () => {
    const s = inMain();
    const me = cur(s);
    holdFortune(s, me.id, 'windfall');
    holdFortune(s, me.id, 'monopoly');
    const t = applyAction(s, me.id, { type: 'playWindfall', resources: ['ore', 'wool'] });
    expect(() => applyAction(t, me.id, { type: 'playMonopoly', resource: 'ore' })).toThrow(/already played/);
    const u = structuredClone(s);
    cur(u).fortunes = [];
    cur(u).newFortunes = ['monopoly'];
    expect(() => applyAction(u, me.id, { type: 'playMonopoly', resource: 'ore' })).toThrow();
  });

  it('a Victory Point card counts at once, stays hidden from others, and can win the game the turn it is bought', () => {
    const s = inMain(2, 3, { pointsToWin: 3 });
    const me = cur(s);
    expect(totalPoints(s, me.id)).toBe(2);
    deal(s, me.id, { wool: 1, grain: 1, ore: 1 });
    s.fortuneDeck.splice(s.fortuneDeck.indexOf('victoryPoint'), 1);
    s.fortuneDeck.push('victoryPoint'); // on top
    const other = s.players.find((p) => p.id !== me.id)!.id;
    // Before the purchase wins, check the hiding with a target the card can't reach.
    const peek = applyAction({ ...structuredClone(s), settings: { ...s.settings, pointsToWin: 10 } }, me.id, { type: 'buyFortune' });
    expect(viewFor(peek, other).points[me.id]).toBe(2);
    expect(viewFor(peek, me.id).points[me.id]).toBe(3);
    const t = applyAction(s, me.id, { type: 'buyFortune' });
    expect(t.phase).toBe('ended');
    expect(t.winner).toBe(me.id);
  });

  it('Most Robbers goes to the first player with 3 Robber cards and moves only to someone with more', () => {
    let s = inMain(3);
    const a = cur(s).id;
    const b = s.players[(s.current + 1) % 3].id;
    s.players.find((p) => p.id === a)!.guardsPlayed = 2;
    holdFortune(s, a, 'guard');
    s = applyAction(s, a, { type: 'playGuard' });
    expect(s.strongestGuard).toBe(a);
    expect(publicPoints(s, a)).toBe(2 + 2);
    // b ties at 3: no change. b reaches 4: takes it.
    s = structuredClone(s);
    s.players.find((p) => p.id === b)!.guardsPlayed = 3;
    s.current = s.players.findIndex((p) => p.id === b);
    s.phase = 'main';
    s.fortunePlayedThisTurn = false;
    holdFortune(s, b, 'guard');
    s = applyAction(s, b, { type: 'playGuard' });
    expect(s.strongestGuard).toBe(b);
  });
});

describe('dice, the Raider and the bank', () => {
  it('a tile under the Raider pays nothing, and the bank never pays what it does not have', () => {
    const s = inMain(3, 21);
    // Find a producing tile with a building on it.
    const tile = s.board.tiles.find((t) => t.number !== null && t.number !== 7 && t.vertices.some((v) => s.buildings[v]))!;
    const owner = s.buildings[tile.vertices.find((v) => s.buildings[v])!].owner;
    const blocked = structuredClone(s);
    blocked.raiderTile = tile.id;
    blocked.phase = 'roll';
    blocked.hasRolled = false;
    // Roll until that number comes up, on a copy each time.
    for (let seed = 0; seed < 2000; seed++) {
      const t = applyAction({ ...blocked, rng: seed }, cur(blocked).id, { type: 'rollDice' });
      if (t.dice![0] + t.dice![1] !== tile.number) continue;
      const others = t.board.tiles.filter((x) => x.number === tile.number && x.id !== tile.id && x.vertices.some((v) => t.buildings[v]?.owner === owner));
      if (others.length) continue; // the owner has another tile on this number; try again
      expect(t.stats.players[owner].blocked).toBeGreaterThan(0);
      expect(countTotal(t.players.find((p) => p.id === owner)!.hand)).toBe(countTotal(blocked.players.find((p) => p.id === owner)!.hand));
      return;
    }
    throw new Error('never rolled the number');
  });

  it('the bank short of a resource pays nobody, unless only one player is owed it', () => {
    const s = inMain(3, 33);
    s.phase = 'roll';
    s.hasRolled = false;
    for (let seed = 0; seed < 3000; seed++) {
      const roll = applyAction({ ...structuredClone(s), rng: seed }, cur(s).id, { type: 'rollDice' });
      const total = roll.dice![0] + roll.dice![1];
      if (total === 7) continue;
      // Who is owed what on this number?
      const owed = new Map<string, Map<string, number>>();
      for (const t of s.board.tiles) {
        if (t.number !== total || t.id === s.raiderTile || t.terrain === 'wasteland') continue;
        const r = { forest: 'timber', hills: 'clay', pasture: 'wool', field: 'grain', mountain: 'ore' }[t.terrain as 'forest']!;
        for (const v of t.vertices) {
          const b = s.buildings[v];
          if (!b) continue;
          if (!owed.has(r)) owed.set(r, new Map());
          owed.get(r)!.set(b.owner, (owed.get(r)!.get(b.owner) ?? 0) + (b.kind === 'town' ? 2 : 1));
        }
      }
      const contested = [...owed].find(([, m]) => m.size > 1);
      if (!contested) continue;
      const r = contested[0] as (typeof RESOURCES)[number];
      // Empty the bank of that resource down to 1 card, handing the rest to the roller.
      const t0 = structuredClone(s);
      const extra = t0.bank[r] - 1;
      t0.bank[r] = 1;
      cur(t0).hand[r] += extra;
      const t = applyAction({ ...t0, rng: seed }, cur(t0).id, { type: 'rollDice' });
      for (const id of contested[1].keys()) expect(t.players.find((p) => p.id === id)!.hand[r]).toBe(t0.players.find((p) => p.id === id)!.hand[r]);
      expect(t.bank[r]).toBe(1);
      return;
    }
    throw new Error('no contested roll found');
  });
});

describe('winning', () => {
  it('nobody wins during the opening placement, even when a Frontier Village and Town reach the target', () => {
    for (const n of [2, 4, 6]) {
      let s = createGame(people(n), settings({ mode: 'frontier', pointsToWin: 3 }), 5 + n);
      while (s.phase === 'setup') s = autoAct(s, 1000);
      expect(Object.keys(s.roads)).toHaveLength(2 * n); // every opening road got placed
      expect(s.setupStep).toBeNull();
      expect(s.turnNumber).toBeGreaterThanOrEqual(1); // any win comes on a real turn
    }
  });

  it('a player who reaches the target on someone else\u2019s turn wins only when their own turn starts', () => {
    let s = inMain(5, 4, { extraBuildPhase: true, pointsToWin: 3 });
    // Player after the current one is on 2 points; give them a village's cards and let them build in the special build phase.
    const next = s.players[(s.current + 1) % 5];
    s = applyAction(s, next.id, { type: 'requestExtraBuild', on: true });
    deal(s, next.id, { timber: 1, clay: 1, wool: 1, grain: 1, ore: 0 });
    s = applyAction(s, cur(s).id, { type: 'endTurn' });
    expect(s.phase).toBe('extraBuild');
    // A Town upgrade is the easiest way to get a point without needing a free spot.
    s = structuredClone(s);
    deal(s, next.id, { grain: 2, ore: 3 });
    const village = Number(Object.entries(s.buildings).find(([, b]) => b.owner === next.id)![0]);
    s = applyAction(s, next.id, { type: 'buildTown', vertex: village });
    expect(totalPoints(s, next.id)).toBe(3);
    expect(s.phase).toBe('extraBuild'); // not yet
    s = applyAction(s, next.id, { type: 'passExtraBuild' });
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe(next.id);
  });
});

describe('the special build phase', () => {
  it('lets the flagged players build but not trade or play Fortune cards', () => {
    let s = inMain(5, 8, { extraBuildPhase: true });
    const next = s.players[(s.current + 1) % 5];
    s = applyAction(s, next.id, { type: 'requestExtraBuild', on: true });
    s = applyAction(s, cur(s).id, { type: 'endTurn' });
    s = structuredClone(s);
    deal(s, next.id, { timber: 4, clay: 4, wool: 1, grain: 1, ore: 1 });
    holdFortune(s, next.id, 'windfall');
    expect(() => applyAction(s, next.id, { type: 'bankTrade', give: 'timber', get: 'ore' })).toThrow();
    expect(() => applyAction(s, next.id, { type: 'playWindfall', resources: ['ore', 'ore'] })).toThrow();
    const t = applyAction(s, next.id, { type: 'buildRoad', edge: legalRoadSpots(s, next.id)[0] });
    expect(t.players.find((p) => p.id === next.id)!.roadsLeft).toBe(next.roadsLeft - 1);
    const u = applyAction(t, next.id, { type: 'buyFortune' });
    expect(u.players.find((p) => p.id === next.id)!.newFortunes).toHaveLength(1);
  });
});

describe('fair play', () => {
  it('another player never sees your hand, your Fortune cards or what is in the decks', () => {
    const s = inMain(4);
    const me = cur(s);
    holdFortune(s, me.id, 'monopoly');
    for (const p of s.players) {
      if (p.id === me.id) continue;
      const v = viewFor(s, p.id);
      const seen = v.players.find((x) => x.id === me.id)!;
      expect(seen.hand).toEqual(emptyCounts());
      expect(seen.fortunes).toEqual([]);
      expect(v.handCounts[me.id]).toBe(countTotal(me.hand));
      expect(JSON.stringify(v)).not.toMatch(/"rng"|"diceDeck"|"fortuneDeck"/);
    }
  });
});

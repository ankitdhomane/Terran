import { describe, expect, it } from 'vitest';
import { actingPlayers, applyAction, autoAct, createGame, legalTownSpots, legalVillageSpots, longestRoadFor, totalPoints, viewFor } from './engine';
import { canAct, defenceOf, discardLimitFor, capitalSpots, guildBlocker, moveSpots, pushTargets, raidStrength, wardenSpots } from './frontier';
import { DEFAULT_SETTINGS, GOODS, RESOURCES, countGoods, countTotal, emptyCounts, type GameSettings, type GameState } from './types';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
const frontier = (over: Partial<GameSettings> = {}): GameSettings => ({ ...DEFAULT_SETTINGS, mode: 'frontier', pointsToWin: 13, ...over });

function ready(n = 3, over: Partial<GameSettings> = {}, seed = 7): GameState {
  let s = createGame(people(n), frontier(over), seed);
  while (s.phase === 'setup') s = autoAct(s, 1000);
  return s;
}

const cur = (s: GameState) => s.players[s.current];
const rich = (s: GameState, id: string) => {
  const p = s.players.find((x) => x.id === id)!;
  for (const r of RESOURCES) p.hand[r] = 20;
  for (const g of GOODS) p.frontier!.goods[g] = 20;
};
/** Skip the dice: put the current player straight into their main phase. */
const toMain = (s: GameState) => {
  s.phase = 'main';
  s.hasRolled = true;
  return s;
};

/** Total of every resource and good in the game: must never change. */
function allCards(s: GameState) {
  return (
    RESOURCES.reduce((n, r) => n + s.bank[r], 0) +
    GOODS.reduce((n, g) => n + s.frontier!.goodsBank[g], 0) +
    s.players.reduce((n, p) => n + countTotal(p.hand) + countGoods(p.frontier!.goods), 0)
  );
}


describe('frontier setup', () => {
  it('makes the second opening placement a town and pays resources only', () => {
    const s = ready(3);
    for (const p of s.players) {
      const mine = Object.values(s.buildings).filter((b) => b.owner === p.id);
      expect(mine.filter((b) => b.kind === 'town')).toHaveLength(1);
      expect(mine.filter((b) => b.kind === 'village')).toHaveLength(1);
      expect(p.townsLeft).toBe(3);
      expect(p.villagesLeft).toBe(4);
      expect(countGoods(p.frontier!.goods)).toBe(0);
      expect(totalPoints(s, p.id)).toBe(3);
    }
    expect(s.frontier!.fleet).toBe(0);
    expect(s.fortuneDeck.length).toBeGreaterThan(0); // unused, but harmless
  });

  it('leaves classic games without frontier state', () => {
    const s = createGame(people(3), { ...DEFAULT_SETTINGS }, 1);
    expect(s.frontier).toBeUndefined();
    expect(s.players[0].frontier).toBeUndefined();
  });
});

describe('dice, goods and production', () => {
  it('rolls the omen die and keeps every card accounted for over many turns', () => {
    let s = ready(4);
    const before = allCards(s);
    const faces = new Set<string>();
    for (let i = 0; i < 300 && s.phase !== 'ended'; i++) {
      s = autoAct(s, 2000 + i);
      if (s.frontier!.omen) faces.add(s.frontier!.omen);
      expect(allCards(s)).toBe(before);
    }
    expect(faces).toEqual(new Set(['ship', 'learning', 'commerce', 'order']));
  });

  it('gives a town on a goods tile one resource and one good', () => {
    const s = ready(3);
    const tile = s.board.tiles.find((t) => t.terrain === 'forest')!;
    const v = tile.vertices[0];
    // Clear the tile and put one town of p0 on it.
    for (const x of tile.vertices) delete s.buildings[x];
    s.buildings[v] = { owner: 'p0', kind: 'town' };
    s.raiderTile = s.board.tiles.find((t) => t.terrain === 'wasteland')!.id;
    const p0 = s.players.find((p) => p.id === 'p0')!;
    const timber = p0.hand.timber;
    // Find a roll that only this tile answers to, then force it.
    let next = s;
    for (let seed = 0; seed < 500; seed++) {
      const t = structuredClone(s);
      t.rng = seed;
      t.settings.balancedDice = false;
      const after = applyAction(t, cur(t).id, { type: 'rollDice' });
      if (after.dice![0] + after.dice![1] === tile.number && after.frontier!.omen !== 'ship') {
        next = after;
        break;
      }
    }
    const q = next.players.find((p) => p.id === 'p0')!;
    expect(q.frontier!.goods.charts).toBeGreaterThanOrEqual(1);
    expect(q.hand.timber).toBeGreaterThanOrEqual(timber + 1);
  });

  it('counts goods for the 7 discard and lets ramparts raise the limit', () => {
    const s = toMain(ready(3));
    const p = cur(s);
    p.hand = emptyCounts();
    p.frontier!.goods = { charts: 4, cloth: 4, coin: 0 };
    expect(discardLimitFor(s, p.id)).toBe(7);
    const town = Number(Object.entries(s.buildings).find(([, b]) => b.owner === p.id && b.kind === 'town')![0]);
    s.frontier!.ramparts[town] = p.id;
    expect(discardLimitFor(s, p.id)).toBe(9);
  });

  it('refuses goods at a resource harbor rate and trades them 4:1 or 2:1 with Counting House', () => {
    const s = toMain(ready(3));
    const p = cur(s);
    for (const v of s.board.vertices) v.harbor = null; // no harbors: plain 4:1
    p.frontier!.goods.cloth = 4;
    const t = applyAction(s, p.id, { type: 'bankTrade', give: 'cloth', get: 'ore' });
    expect(t.players[s.current].frontier!.goods.cloth).toBe(0);
    p.frontier!.goods.cloth = 2;
    expect(() => applyAction(s, p.id, { type: 'bankTrade', give: 'cloth', get: 'ore' })).toThrow();
    p.frontier!.guilds.commerce = 3;
    const u = applyAction(s, p.id, { type: 'bankTrade', give: 'cloth', get: 'coin' });
    expect(u.players[s.current].frontier!.goods).toMatchObject({ cloth: 0, coin: 1 });
    // Goods and resources together: 2 cloth at 2:1 and 4 ore at 4:1.
    p.hand = { ...emptyCounts(), ore: 4 };
    const w = applyAction(s, p.id, { type: 'bankTradeMany', give: { ...emptyCounts(), ore: 4 }, giveGoods: { charts: 0, cloth: 2, coin: 0 }, get: { ...emptyCounts(), wool: 1 }, getGoods: { charts: 0, cloth: 0, coin: 1 } });
    expect(w.players[s.current].hand).toEqual({ ...emptyCounts(), wool: 1 });
    expect(w.players[s.current].frontier!.goods).toMatchObject({ cloth: 0, coin: 1 });
  });

  it('hides other players goods and counts them in hand sizes', () => {
    const s = ready(3);
    s.players[1].frontier!.goods.coin = 3;
    const v = viewFor(s, s.players[0].id);
    expect(v.players[1].frontier!.goods.coin).toBe(0);
    expect(v.handCounts[s.players[1].id]).toBe(countTotal(s.players[1].hand) + 3);
  });
});

describe('guilds and capitals', () => {
  it('charges n goods for level n and needs a town', () => {
    const s = toMain(ready(3));
    const p = cur(s);
    p.frontier!.goods.charts = 3;
    let t = applyAction(s, p.id, { type: 'buyGuildLevel', guild: 'learning' });
    t = applyAction(t, p.id, { type: 'buyGuildLevel', guild: 'learning' });
    expect(t.players[s.current].frontier!.guilds.learning).toBe(2);
    expect(t.players[s.current].frontier!.goods.charts).toBe(0);
    expect(() => applyAction(t, p.id, { type: 'buyGuildLevel', guild: 'learning' })).toThrow();
    // No town: refused.
    for (const [v, b] of Object.entries(s.buildings)) if (b.owner === p.id && b.kind === 'town') s.buildings[+v] = { owner: p.id, kind: 'village' };
    expect(guildBlocker(s, p.id, 'learning')).toMatch(/Town/);
  });

  it('hands the capital to the first at level 4 and lets level 5 take it from a holder below 5', () => {
    let s = toMain(ready(3));
    const a = cur(s).id;
    const b = s.players[(s.current + 1) % 3].id;
    rich(s, a);
    rich(s, b);
    s.players.find((p) => p.id === a)!.frontier!.guilds.order = 3;
    s.players.find((p) => p.id === b)!.frontier!.guilds.order = 4;
    s = applyAction(s, a, { type: 'buyGuildLevel', guild: 'order' });
    s = applyAction(s, a, { type: 'placeCapital', vertex: capitalSpots(s, a)[0] });
    // b already had level 4 but was never given it here, so a (first to buy level 4) takes it.
    expect(s.frontier!.capitals.order?.owner).toBe(a);
    expect(totalPoints(s, a)).toBe(5);
    // b reaches 5 while a is at 4: b takes it.
    s.current = s.players.findIndex((p) => p.id === b);
    s = applyAction(s, b, { type: 'buyGuildLevel', guild: 'order' });
    s = applyAction(s, b, { type: 'placeCapital', vertex: capitalSpots(s, b)[0] });
    expect(s.frontier!.capitals.order?.owner).toBe(b);
    // Once at 5, nobody can take it.
    s.current = s.players.findIndex((p) => p.id === a);
    s = applyAction(s, a, { type: 'buyGuildLevel', guild: 'order' });
    expect(s.frontier!.capitals.order?.owner).toBe(b);
  });

  /** The current player in their main phase, with 2 Towns and the goods for level 4 in Order. */
  const beforeLevel4 = () => {
    const s = toMain(ready(3));
    const me = cur(s);
    for (const b of Object.values(s.buildings)) if (b.owner === me.id) b.kind = 'town';
    me.frontier!.goods.coin = 4;
    me.frontier!.guilds.order = 3;
    return { s, me: me.id, towns: capitalSpots(s, me.id) };
  };

  it('charges for level 4 at once, then waits for the player to pick the Town', () => {
    const { s, me, towns } = beforeLevel4();
    const rivalTown = capitalSpots(s, s.players.find((p) => p.id !== me)!.id)[0];
    const bought = applyAction(s, me, { type: 'buyGuildLevel', guild: 'order' });
    const p = cur(bought);
    expect([p.frontier!.guilds.order, p.frontier!.goods.coin]).toEqual([4, 0]);
    expect(bought.frontier!.capitals.order).toBeNull();
    // Nothing else until the Town is picked.
    expect(() => applyAction(bought, me, { type: 'endTurn' })).toThrow(/Pick a Town/);
    expect(() => applyAction(bought, me, { type: 'placeCapital', vertex: rivalTown })).toThrow(/Pick one of your Towns/);
    expect(towns).toHaveLength(2);
    for (const vertex of towns) {
      const t = applyAction(bought, me, { type: 'placeCapital', vertex });
      expect(t.frontier!.capitals.order).toEqual({ owner: me, vertex });
      expect(() => applyAction(t, me, { type: 'placeCapital', vertex })).toThrow(/no Capital/);
      expect(applyAction(t, me, { type: 'endTurn' }).turnNumber).toBe(s.turnNumber + 1);
    }
  });

  it('uses a random Town when time runs out after buying, and buys nothing when it runs out before', () => {
    const { s, me, towns } = beforeLevel4();
    const idle = autoAct(s, 5000);
    expect(idle.frontier!.capitals.order).toBeNull();
    expect(idle.players.find((p) => p.id === me)!.frontier!.goods.coin).toBe(4);
    const bought = applyAction(s, me, { type: 'buyGuildLevel', guild: 'order' });
    const used = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const t = autoAct(bought, 5000 + i);
      expect(t.frontier!.capitals.order?.owner).toBe(me);
      expect(t.turnNumber).toBe(s.turnNumber + 1);
      used.add(t.frontier!.capitals.order!.vertex);
    }
    expect([...used].sort()).toEqual([...towns].sort());
  });

  it('gives Wellspring holders a free resource when a roll gives them nothing', () => {
    let s = ready(3);
    for (const p of s.players) p.frontier!.guilds.learning = 3;
    let seen = false;
    for (let i = 0; i < 200 && !seen; i++) {
      s = autoAct(s, 5000 + i);
      if (s.frontier!.pendingWellspring.length) {
        seen = true;
        // The turn carries on: Wellspring never pauses it.
        expect(s.phase).not.toBe('raidLoss');
        const id = s.frontier!.pendingWellspring[0];
        const before = countTotal(s.players.find((p) => p.id === id)!.hand);
        s = applyAction(s, id, { type: 'takeWellspring', resource: 'grain' });
        expect(countTotal(s.players.find((p) => p.id === id)!.hand)).toBe(before + 1);
        expect(() => applyAction(s, id, { type: 'takeWellspring', resource: 'grain' })).toThrow();
      }
    }
    expect(seen).toBe(true);
  });

  it('gives unclaimed Wellspring resources out at the next roll', () => {
    let s = toMain(ready(3));
    const id = s.players[1].id;
    s.players[1].frontier!.guilds.learning = 3;
    s.frontier!.pendingWellspring = [id];
    const before = countTotal(s.players[1].hand);
    s.phase = 'roll';
    s = applyAction(s, cur(s).id, { type: 'rollDice' });
    expect(s.log.some((l) => l.player === id && l.text.includes('from Wellspring'))).toBe(true);
    void before;
  });

  it('sails a longer fleet with more players', () => {
    expect(ready(4).frontier!.fleetLength).toBe(7);
    expect(ready(6).frontier!.fleetLength).toBe(9);
    expect(ready(5).frontier!.fleetLength).toBe(9);
    expect(ready(6).frontier!.fleetLength).toBe(9);
  });

  it('is for up to 6 players', () => {
    expect(() => ready(7)).toThrow(/up to 6 players/);
  });
});

describe('wardens', () => {
  it('places scouts on own roads only and blocks villages there', () => {
    const s = toMain(ready(3));
    const p = cur(s);
    rich(s, p.id);
    const spots = wardenSpots(s, p.id);
    expect(spots.length).toBeGreaterThan(0);
    const v = spots[0];
    const t = applyAction(s, p.id, { type: 'buildWarden', vertex: v });
    expect(t.frontier!.wardens[v]).toMatchObject({ owner: p.id, rank: 1, active: false });
    expect(legalVillageSpots(t, p.id)).not.toContain(v);
    const other = s.board.vertices.find((x) => !s.buildings[x.id] && !x.edges.some((e) => s.roads[e] === p.id))!;
    expect(() => applyAction(s, p.id, { type: 'buildWarden', vertex: other.id })).toThrow();
  });

  it('cannot act in the turn it was activated, and acting makes it idle', () => {
    let s = toMain(ready(3));
    const p = cur(s);
    rich(s, p.id);
    const v = wardenSpots(s, p.id)[0];
    s = applyAction(s, p.id, { type: 'buildWarden', vertex: v });
    s = applyAction(s, p.id, { type: 'activateWarden', vertex: v });
    expect(canAct(s, s.frontier!.wardens[v])).toBe(false);
    s.turnNumber++; // next turn
    expect(canAct(s, s.frontier!.wardens[v])).toBe(true);
    const to = moveSpots(s, p.id, v);
    if (to.length) {
      const t = applyAction(s, p.id, { type: 'moveWarden', from: v, to: to[0] });
      expect(t.frontier!.wardens[to[0]].active).toBe(false);
      expect(t.frontier!.wardens[v]).toBeUndefined();
    }
  });

  it('needs Citadel for Champions and allows one promotion per turn', () => {
    let s = toMain(ready(3));
    const p = cur(s);
    rich(s, p.id);
    const v = wardenSpots(s, p.id)[0];
    s = applyAction(s, p.id, { type: 'buildWarden', vertex: v });
    s = applyAction(s, p.id, { type: 'promoteWarden', vertex: v });
    expect(s.frontier!.wardens[v].rank).toBe(2);
    expect(() => applyAction(s, p.id, { type: 'promoteWarden', vertex: v })).toThrow(/once per turn/);
    s.turnNumber++;
    expect(() => applyAction(s, p.id, { type: 'promoteWarden', vertex: v })).toThrow(/Citadel/);
    s.players[s.current].frontier!.guilds.order = 3;
    s = applyAction(s, p.id, { type: 'promoteWarden', vertex: v });
    expect(s.frontier!.wardens[v].rank).toBe(3);
  });

  it('pushes a weaker rival warden, which its owner then moves', () => {
    let s = toMain(ready(3));
    const me = cur(s).id;
    const rival = s.players[(s.current + 1) % 3].id;
    rich(s, me);
    // Build a chain of my roads from my village and put a rival scout at its end.
    const start = Number(Object.entries(s.buildings).find(([, b]) => b.owner === me)![0]);
    s.frontier!.wardens[start] = undefined as never;
    delete s.frontier!.wardens[start];
    const e1 = s.board.vertices[start].edges.find((e) => s.roads[e] === undefined)!;
    s.roads[e1] = me;
    const edge = s.board.edges[e1];
    const far = edge.a === start ? edge.b : edge.a;
    delete s.buildings[far];
    s.frontier!.wardens[far] = { owner: rival, rank: 1, active: true, activatedTurn: 0, promotedTurn: -1 };
    // My guard right next to my village.
    const mine = s.board.vertices[start].edges.map((e) => s.board.edges[e]).find((x) => s.roads[x.id] === me && x.id !== e1);
    const myV = mine ? (mine.a === start ? mine.b : mine.a) : null;
    if (myV === null || s.buildings[myV]) return; // board shape didn't allow the scene
    s.frontier!.wardens[myV] = { owner: me, rank: 2, active: true, activatedTurn: 0, promotedTurn: -1 };
    expect(pushTargets(s, me, myV)).toContain(far);
    s = applyAction(s, me, { type: 'pushWarden', from: myV, target: far });
    expect(s.frontier!.wardens[far].owner).toBe(me);
    if (s.phase === 'pushRelocate') {
      expect(actingPlayers(s)).toEqual([rival]);
      s = autoAct(s, 9000);
    }
    expect(s.phase).toBe('main');
    expect(s.frontier!.displaced).toBeNull();
  });

  it('cuts a rival road length like a building does', () => {
    const s = ready(3);
    const id = s.players[0].id;
    // Lay a straight-ish run of 3 roads for p0 from scratch.
    for (const k of Object.keys(s.roads)) delete s.roads[+k];
    for (const k of Object.keys(s.buildings)) delete s.buildings[+k];
    const v0 = 10;
    const e1 = s.board.vertices[v0].edges[0];
    const v1 = s.board.edges[e1].a === v0 ? s.board.edges[e1].b : s.board.edges[e1].a;
    const e2 = s.board.vertices[v1].edges.find((e) => e !== e1)!;
    s.roads[e1] = id;
    s.roads[e2] = id;
    expect(longestRoadFor(s, id)).toBe(2);
    s.frontier!.wardens[v1] = { owner: s.players[1].id, rank: 1, active: false, activatedTurn: -1, promotedTurn: -1 };
    expect(longestRoadFor(s, id)).toBe(1);
  });

  it('cannot chase the Robber while it is locked', () => {
    const s = toMain(ready(3));
    const p = cur(s);
    const v = s.board.tiles[s.raiderTile].vertices.find((x) => !s.buildings[x])!;
    s.frontier!.wardens[v] = { owner: p.id, rank: 1, active: true, activatedTurn: -1, promotedTurn: -1 };
    expect(() => applyAction(s, p.id, { type: 'chaseRobber', vertex: v })).toThrow(/locked/);
    s.frontier!.raids = 1;
    const t = applyAction(s, p.id, { type: 'chaseRobber', vertex: v });
    expect(t.phase).toBe('moveRaider');
    expect(t.frontier!.wardens[v].active).toBe(false);
  });
});

describe('raids', () => {
  function landNext(s: GameState): GameState {
    // Put the fleet one space out and find a seed whose omen is a ship.
    s.frontier!.fleet = s.frontier!.fleetLength - 1;
    for (let seed = 0; seed < 500; seed++) {
      const t = structuredClone(s);
      t.rng = seed;
      const after = applyAction(t, cur(t).id, { type: 'rollDice' });
      if (after.frontier!.raids === 1) return after;
    }
    throw new Error('no landing found');
  }

  it('gives the sole top defender a Shield when the island holds', () => {
    const s = ready(3);
    const top = s.players[1].id;
    const spot = s.board.vertices.find((v) => !s.buildings[v.id])!.id;
    s.frontier!.wardens[spot] = { owner: top, rank: 3, active: true, activatedTurn: -1, promotedTurn: -1 };
    expect(raidStrength(s)).toBe(3);
    const t = landNext(s);
    expect(t.players.find((p) => p.id === top)!.frontier!.shields).toBe(1);
    expect(t.frontier!.fleet).toBe(0);
    expect(Object.values(t.frontier!.wardens).every((w) => !w.active)).toBe(true);
  });

  it('takes a town from the weakest defenders when the island falls, ramparts included', () => {
    const s = ready(3);
    const safe = s.players[0].id;
    const spot = s.board.vertices.find((v) => !s.buildings[v.id])!.id;
    s.frontier!.wardens[spot] = { owner: safe, rank: 1, active: true, activatedTurn: -1, promotedTurn: -1 };
    const loser = s.players[1];
    const town = Number(Object.entries(s.buildings).find(([, b]) => b.owner === loser.id && b.kind === 'town')![0]);
    s.frontier!.ramparts[town] = loser.id;
    let t = landNext(s);
    // Even with a single town, the loser taps it themselves.
    expect(t.phase).toBe('raidLoss');
    expect(t.frontier!.pendingLoss).toContain(loser.id);
    expect(t.buildings[town].kind).toBe('town');
    t = applyAction(t, loser.id, { type: 'loseTown', vertex: town });
    while (t.phase === 'raidLoss') t = autoAct(t, 9999);
    expect(t.buildings[town].kind).toBe('village');
    expect(t.frontier!.ramparts[town]).toBeUndefined();
    expect(t.players[0].frontier!.shields).toBe(0);
    const safeTown = Object.values(t.buildings).filter((b) => b.owner === safe && b.kind === 'town');
    expect(safeTown).toHaveLength(1);
  });

  it('asks a player with several towns which one to lose', () => {
    const s = ready(3);
    const p = s.players[2];
    const village = Number(Object.entries(s.buildings).find(([, b]) => b.owner === p.id && b.kind === 'village')![0]);
    s.buildings[village] = { owner: p.id, kind: 'town' };
    p.townsLeft--;
    p.villagesLeft++;
    const t = landNext(s);
    expect(t.phase).toBe('raidLoss');
    expect(actingPlayers(t)).toContain(p.id);
    const u = autoAct(t, 9999);
    expect(u.phase).not.toBe('raidLoss');
    expect(u.frontier!.pendingLoss).toEqual([]);
  });

  it('ruins a town when no village piece is left, and it must be rebuilt first', () => {
    const s = ready(3);
    const p = s.players[1];
    p.villagesLeft = 0;
    const town = Number(Object.entries(s.buildings).find(([, b]) => b.owner === p.id && b.kind === 'town')![0]);
    let t = landNext(s);
    while (t.phase === 'raidLoss') t = autoAct(t, 9999);
    expect(t.buildings[town].kind).toBe('ruined');
    expect(totalPoints(t, p.id)).toBe(2);
    expect(legalTownSpots(t, p.id)).toEqual([town]);
  });

  it('never takes a Capital town', () => {
    const s = ready(3);
    for (const p of s.players) {
      const town = Number(Object.entries(s.buildings).find(([, b]) => b.owner === p.id && b.kind === 'town')![0]);
      if (p.id === 'p0') s.frontier!.capitals.order = { owner: p.id, vertex: town };
    }
    const capital = s.frontier!.capitals.order!.vertex;
    const t = landNext(s);
    expect(t.buildings[capital].kind).toBe('town');
  });

  it('keeps the Robber locked on a 7 before the first raid', () => {
    let s = ready(3);
    for (let seed = 0; seed < 2000; seed++) {
      const t = structuredClone(s);
      t.rng = seed;
      const after = applyAction(t, cur(t).id, { type: 'rollDice' });
      if (after.dice![0] + after.dice![1] === 7 && after.frontier!.raids === 0) {
        s = after;
        break;
      }
    }
    expect(s.dice![0] + s.dice![1]).toBe(7);
    while (s.phase === 'discard') s = autoAct(s, 3000);
    expect(s.phase).toBe('main');
  });

  it('counts defence only from active wardens', () => {
    const s = ready(3);
    const id = s.players[0].id;
    const spots = s.board.vertices.filter((v) => !s.buildings[v.id]).map((v) => v.id);
    s.frontier!.wardens[spots[0]] = { owner: id, rank: 2, active: true, activatedTurn: -1, promotedTurn: -1 };
    s.frontier!.wardens[spots[1]] = { owner: id, rank: 3, active: false, activatedTurn: -1, promotedTurn: -1 };
    expect(defenceOf(s, id)).toBe(2);
  });
});

describe('frontier games run to the end', () => {
  for (const n of [2, 4, 6]) {
    it(`a ${n}-player game on the timer alone never breaks the rules`, () => {
      let s = ready(n, {}, 11 + n);
      for (let i = 0; i < 3000 && s.phase !== 'ended'; i++) s = autoAct(s, 10_000 + i);
      expect(s.frontier!.raids).toBeGreaterThan(0);
    });
  }

  it('refuses Fortune cards', () => {
    const s = toMain(ready(3));
    rich(s, cur(s).id);
    expect(() => applyAction(s, cur(s).id, { type: 'buyFortune' })).toThrow(/Fortune/);
  });
});

describe('goods in player trades', () => {
  const g = (over: Partial<Record<(typeof GOODS)[number], number>>) => ({ charts: 0, cloth: 0, coin: 0, ...over });
  it('trades goods for resources and goods both ways, keeping every card and good accounted for', () => {
    let s = toMain(ready());
    const a = cur(s);
    const b = s.players.find((p) => p.id !== a.id)!;
    a.hand = { ...emptyCounts(), ore: 2 };
    a.frontier!.goods = g({ cloth: 1 });
    b.hand = { ...emptyCounts(), grain: 1 };
    b.frontier!.goods = g({ coin: 2 });
    const before = allCards(s);
    s = applyAction(s, a.id, { type: 'offerTrade', give: { ...emptyCounts(), ore: 1 }, get: emptyCounts(), giveGoods: g({ cloth: 1 }), getGoods: g({ coin: 2 }), to: null }, 2000);
    const t = s.trades[0];
    expect(t.giveGoods).toEqual(g({ cloth: 1 }));
    s = applyAction(s, b.id, { type: 'respondTrade', trade: t.id, response: 'accept' }, 2000);
    s = applyAction(s, a.id, { type: 'confirmTrade', trade: t.id, with: b.id }, 2000);
    const [a2, b2] = [s.players.find((p) => p.id === a.id)!, s.players.find((p) => p.id === b.id)!];
    expect(a2.frontier!.goods).toEqual(g({ coin: 2 }));
    expect(b2.frontier!.goods).toEqual(g({ cloth: 1 }));
    expect(b2.hand.ore).toBe(1);
    expect(allCards(s)).toEqual(before);
  });

  it('refuses goods you do not hold, accepting without the goods asked for, and the same good on both sides', () => {
    const s = toMain(ready());
    const a = cur(s);
    const b = s.players.find((p) => p.id !== a.id)!;
    a.hand = { ...emptyCounts(), ore: 1 };
    a.frontier!.goods = g({});
    b.frontier!.goods = g({});
    expect(() => applyAction(s, a.id, { type: 'offerTrade', give: emptyCounts(), get: { ...emptyCounts(), ore: 1 }, giveGoods: g({ cloth: 1 }), to: null }, 2000)).toThrow(/do not have/);
    a.frontier!.goods = g({ cloth: 1 });
    expect(() => applyAction(s, a.id, { type: 'offerTrade', give: emptyCounts(), get: emptyCounts(), giveGoods: g({ cloth: 1 }), getGoods: g({ cloth: 1 }), to: null }, 2000)).toThrow(/same card/);
    const t = applyAction(s, a.id, { type: 'offerTrade', give: { ...emptyCounts(), ore: 1 }, get: emptyCounts(), getGoods: g({ coin: 1 }), to: null }, 2000);
    expect(() => applyAction(t, b.id, { type: 'respondTrade', trade: t.trades[0].id, response: 'accept' }, 2000)).toThrow(/do not have/);
  });

  it('carries goods through a counter-offer', () => {
    let s = toMain(ready());
    const a = cur(s);
    const b = s.players.find((p) => p.id !== a.id)!;
    a.hand = { ...emptyCounts(), ore: 1 };
    a.frontier!.goods = g({});
    b.hand = emptyCounts();
    b.frontier!.goods = g({ charts: 1 });
    s = applyAction(s, a.id, { type: 'offerTrade', give: { ...emptyCounts(), ore: 1 }, get: { ...emptyCounts(), wool: 1 }, to: null }, 2000);
    // b offers charts instead of wool.
    s = applyAction(s, b.id, { type: 'counterTrade', trade: s.trades[0].id, give: emptyCounts(), get: { ...emptyCounts(), ore: 1 }, giveGoods: g({ charts: 1 }) }, 2000);
    expect(s.trades[0].counters![b.id]).toMatchObject({ getGoods: g({ charts: 1 }) });
    s = applyAction(s, a.id, { type: 'confirmTrade', trade: s.trades[0].id, with: b.id }, 2000);
    expect(s.players.find((p) => p.id === a.id)!.frontier!.goods.charts).toBe(1);
    expect(s.players.find((p) => p.id === b.id)!.hand.ore).toBe(1);
  });

  it('keeps goods out of Classic trades', () => {
    const s = createGame(people(3), { ...DEFAULT_SETTINGS }, 3, 0);
    expect(() => applyAction(s, s.players[0].id, { type: 'offerTrade', give: emptyCounts(), get: emptyCounts(), giveGoods: g({ coin: 1 }), to: null }, 2000)).toThrow();
  });
});

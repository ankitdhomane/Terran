// Stress test for Frontier mode: many bot-only games and random-move games, with the rules
// checked after every single move. STRESS_GAMES=N runs a deeper pass; the default stays quick.

import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GameError, actingPlayers, applyAction, autoAct, createGame, legalRoadSpots, legalTownSpots, legalVillageSpots, longestRoadFor, totalPoints, publicPoints } from '../shared/engine';
import { capitalAt, losableTowns, moveSpots, pushTargets, rampartSpots, wardenSpots } from '../shared/frontier';
import { MAPS } from '../shared/maps';
import { Rng } from '../shared/rng';
import { DEFAULT_SETTINGS, GOODS, GUILDS, RESOURCES, emptyCounts, emptyGoods, type Action, type GameSettings, type GameState } from '../shared/types';
import { botAction } from './bot';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
// Slow, so it only runs when asked: STRESS_GAMES=3 npx vitest run src/server/frontier-stress.test.ts
const GAMES = Number(process.env.STRESS_GAMES ?? 0);
const REPORT = process.env.STRESS_REPORT;

function check(s: GameState, goodsTotal: number) {
  const def = MAPS[s.board.mapId];
  const f = s.frontier!;
  for (const r of RESOURCES) expect(s.bank[r] + s.players.reduce((n, p) => n + p.hand[r], 0), `total ${r}`).toBe(def.resourceCardsEach);
  for (const g of GOODS) {
    expect(f.goodsBank[g]).toBeGreaterThanOrEqual(0);
    expect(f.goodsBank[g] + s.players.reduce((n, p) => n + p.frontier!.goods[g], 0), `total ${g}`).toBe(goodsTotal);
  }
  for (const p of s.players) {
    for (const r of RESOURCES) expect(p.hand[r]).toBeGreaterThanOrEqual(0);
    for (const g of GOODS) expect(p.frontier!.goods[g]).toBeGreaterThanOrEqual(0);
    const mine = Object.entries(s.buildings).filter(([, b]) => b.owner === p.id);
    expect(mine.filter(([, b]) => b.kind === 'village').length + p.villagesLeft, `${p.id} villages`).toBe(5);
    expect(mine.filter(([, b]) => b.kind === 'town').length + p.townsLeft, `${p.id} towns`).toBe(4);
    expect(Object.values(s.roads).filter((o) => o === p.id).length + p.roadsLeft).toBe(15);
    expect(p.longestRoad).toBe(longestRoadFor(s, p.id));
    for (const g of GUILDS) expect(p.frontier!.guilds[g]).toBeGreaterThanOrEqual(0), expect(p.frontier!.guilds[g]).toBeLessThanOrEqual(5);
    const wardens = Object.values(f.wardens).filter((w) => w.owner === p.id);
    for (const rank of [1, 2, 3]) expect(wardens.filter((w) => w.rank === rank).length, `${p.id} rank ${rank}`).toBeLessThanOrEqual(2);
    if (wardens.some((w) => w.rank === 3)) {
      // Champions need Citadel (Defector cards come later and are the only exception).
      expect(p.frontier!.guilds.order, `${p.id} has a Champion without Citadel`).toBeGreaterThanOrEqual(3);
    }
    expect(Object.values(f.ramparts).filter((o) => o === p.id).length).toBeLessThanOrEqual(3);
    // Points add up from what is on the board.
    const caps = GUILDS.filter((g) => f.capitals[g]?.owner === p.id).length;
    const built = mine.reduce((n, [, b]) => n + (b.kind === 'town' ? 2 : 1), 0);
    expect(publicPoints(s, p.id)).toBe(built + (s.grandRoute === p.id ? 2 : 0) + caps * 2 + p.frontier!.shields);
    expect(p.fortunes.length + p.newFortunes.length).toBe(0);
  }
  for (const [v, w] of Object.entries(f.wardens)) {
    expect(s.buildings[+v], `warden on a building at ${v}`).toBeUndefined();
    expect(s.players.some((p) => p.id === w.owner)).toBe(true);
  }
  for (const [v, owner] of Object.entries(f.ramparts)) {
    expect(s.buildings[+v]?.kind, `rampart not under a town at ${v}`).toBe('town');
    expect(s.buildings[+v]?.owner).toBe(owner);
  }
  const capVertices = new Set<number>();
  for (const g of GUILDS) {
    const c = f.capitals[g];
    if (!c) continue;
    expect(s.buildings[c.vertex]?.kind, `${g} capital not on a town`).toBe('town');
    expect(s.buildings[c.vertex]?.owner).toBe(c.owner);
    expect(s.players.find((p) => p.id === c.owner)!.frontier!.guilds[g]).toBeGreaterThanOrEqual(4);
    expect(capVertices.has(c.vertex), 'two capitals on one town').toBe(false);
    capVertices.add(c.vertex);
  }
  for (const v of Object.keys(s.buildings).map(Number))
    for (const n of s.board.vertices[v].neighbors) expect(s.buildings[n], `distance rule at ${v}`).toBeUndefined();
  expect(f.fleet).toBeGreaterThanOrEqual(0);
  expect(f.fleet).toBeLessThan(f.fleetLength);
  if (s.settings.robberLock && f.raids === 0) expect(s.raiderTile, 'robber moved before the first raid').toBe(s.board.tiles.find((t) => t.terrain === 'wasteland')!.id);
  if (s.phase === 'raidLoss') {
    expect(f.pendingLoss.length).toBeGreaterThan(0);
    for (const id of f.pendingLoss) expect(losableTowns(s, id).length).toBeGreaterThan(1);
    expect(f.pendingRoll).not.toBeNull();
  } else expect(f.pendingLoss).toEqual([]);
  for (const id of f.pendingWellspring) expect(s.players.find((p) => p.id === id)!.frontier!.guilds.learning).toBeGreaterThanOrEqual(3);
  if (s.phase === 'pushRelocate') expect(f.displaced).not.toBeNull();
  else expect(f.displaced).toBeNull();
  if (s.phase !== 'ended') expect(actingPlayers(s).length, `nobody can act in ${s.phase}`).toBeGreaterThan(0);
  if (s.phase === 'ended') expect(totalPoints(s, s.winner!)).toBeGreaterThanOrEqual(s.settings.pointsToWin);
}

function randomSettings(rng: Rng, n: number): GameSettings {
  return {
    ...DEFAULT_SETTINGS,
    mode: 'frontier',
    maxPlayers: 8,
    mapId: rng.next() < 0.5 ? 'auto' : 'random',
    pointsToWin: Number(process.env.STRESS_POINTS) || [13, 13, 10, 8, 15, 20][rng.int(6)],
    discardLimit: 5 + rng.int(6),
    fleetLength: process.env.STRESS_FLEET ? Number(process.env.STRESS_FLEET) : [0, 0, 5, 7, 9][rng.int(5)],
    robberLock: rng.next() < 0.7,
    extraBuildPhase: n >= 5 && rng.next() < 0.6,
    friendlyRaider: rng.next() < 0.4,
    balancedDice: rng.next() < 0.4,
  };
}

const goodsTotalFor = (s: GameState) => GOODS.reduce((n, g) => n + s.frontier!.goodsBank[g], 0) / 3;

interface GameReport {
  n: number;
  turns: number;
  raids: number;
  held: number;
  fell: number;
  townsLost: number;
  winnerPoints: number;
  capitals: number;
  maxGuild: number;
  wardensBuilt: number;
  pushes: number;
  chases: number;
  ramparts: number;
  wellsprings: number;
  fallbacks: number;
  ended: boolean;
  steps: number;
  winnerFrom: Record<string, number>;
}

function botGame(seed: number, n: number, settings: GameSettings): GameReport {
  let s = createGame(people(n), settings, seed, 0);
  const goods = goodsTotalFor(s);
  const rep: GameReport = { n, turns: 0, raids: 0, held: 0, fell: 0, townsLost: 0, winnerPoints: 0, capitals: 0, maxGuild: 0, wardensBuilt: 0, pushes: 0, chases: 0, ramparts: 0, wellsprings: 0, fallbacks: 0, ended: false, steps: 0, winnerFrom: {} };
  let now = 1;
  let steps = 0;
  for (; steps < 60000 && s.phase !== 'ended'; steps++) {
    now += 500;
    const actor = [...actingPlayers(s), ...s.players.map((p) => p.id)].find((id) => botAction(s, id));
    const a = actor ? botAction(s, actor) : null;
    const before = s;
    if (actor && a) {
      try {
        s = applyAction(s, actor, a, now);
      } catch (e) {
        if (!(e instanceof GameError)) throw e;
        throw new Error(`bot ${actor} tried an illegal ${a.type} in ${s.phase}: ${e.message}`);
      }
      if (a.type === 'buildWarden') rep.wardensBuilt++;
      if (a.type === 'pushWarden') rep.pushes++;
      if (a.type === 'chaseRobber') rep.chases++;
      if (a.type === 'buildRampart') rep.ramparts++;
      if (a.type === 'takeWellspring') rep.wellsprings++;
    } else {
      s = autoAct(s, now);
      rep.fallbacks++;
    }
    if (s.frontier!.raids > before.frontier!.raids) {
      rep.raids++;
      const lost = Object.entries(before.buildings).filter(([v, b]) => b.kind === 'town' && s.buildings[+v]?.kind !== 'town').length;
      const tail = s.log.slice(-8).map((l) => l.text).join(' ');
      if (tail.includes('island holds')) rep.held++;
      else rep.fell++;
      rep.townsLost += lost;
    }
    if (s.phase === 'raidLoss' || before.phase === 'raidLoss') {
      const lost = Object.entries(before.buildings).filter(([v, b]) => b.kind === 'town' && s.buildings[+v]?.kind !== 'town').length;
      if (before.phase === 'raidLoss') rep.townsLost += lost;
    }
    check(s, goods);
  }
  rep.steps = steps;
  rep.turns = s.turnNumber;
  rep.ended = s.phase === 'ended';
  if (!rep.ended && process.env.STRESS_DUMP) {
    for (const p of s.players) {
      const mine = Object.values(s.buildings).filter((b) => b.owner === p.id);
      console.log(p.id, 'pts', totalPoints(s, p.id), 'vil', mine.filter((b) => b.kind === 'village').length, 'town', mine.filter((b) => b.kind === 'town').length, 'ruined', mine.filter((b) => b.kind === 'ruined').length, 'roads', Object.values(s.roads).filter((o) => o === p.id).length, 'hand', JSON.stringify(p.hand), 'goods', JSON.stringify(p.frontier!.goods), 'guilds', JSON.stringify(p.frontier!.guilds), 'wardens', Object.values(s.frontier!.wardens).filter((w) => w.owner === p.id).length);
    }
    console.log('bank', JSON.stringify(s.bank), 'goodsBank', JSON.stringify(s.frontier!.goodsBank), 'phase', s.phase, 'lock', s.settings.robberLock);
    console.log(s.log.slice(-25).map((l) => l.text).join('\n'));
  }
  if (rep.ended) {
    const w = s.winner!;
    rep.winnerPoints = totalPoints(s, w);
    const p = s.players.find((x) => x.id === w)!;
    const caps = GUILDS.filter((g) => s.frontier!.capitals[g]?.owner === w).length;
    const built = Object.values(s.buildings).filter((b) => b.owner === w).reduce((n, b) => n + (b.kind === 'town' ? 2 : 1), 0);
    rep.winnerFrom = { buildings: built, capitals: caps * 2, shields: p.frontier!.shields, route: s.grandRoute === w ? 2 : 0 };
  }
  rep.capitals = GUILDS.filter((g) => s.frontier!.capitals[g]).length;
  rep.maxGuild = Math.max(...s.players.flatMap((p) => GUILDS.map((g) => p.frontier!.guilds[g])));
  return rep;
}

/** Random players throwing random, often illegal, Frontier actions at the engine. */
function fuzzGame(seed: number, n: number, settings: GameSettings, maxSteps: number) {
  const rng = new Rng(seed);
  let s = createGame(people(n), settings, seed, 0);
  const goods = goodsTotalFor(s);
  let now = 1;
  for (let step = 0; step < maxSteps && s.phase !== 'ended'; step++) {
    now += 700;
    const acting = actingPlayers(s);
    const ids = rng.next() < 0.8 && acting.length ? acting : s.players.map((p) => p.id);
    const id = ids[rng.int(ids.length)];
    const me = s.players.find((p) => p.id === id)!;
    // Hand out cards now and then so that expensive actions actually happen.
    if (rng.next() < 0.05) {
      s = structuredClone(s);
      const p = s.players.find((x) => x.id === id)!;
      for (const r of RESOURCES) if (s.bank[r] > 0) s.bank[r]--, p.hand[r]++;
      for (const g of GOODS) if (s.frontier!.goodsBank[g] > 1) (s.frontier!.goodsBank[g] -= 2), (p.frontier!.goods[g] += 2);
    }
    const pick = <T,>(a: T[]) => a[rng.int(a.length)];
    const anyV = () => rng.int(s.board.vertices.length + 4) - 2;
    const mine = Object.keys(s.frontier!.wardens).map(Number).filter((v) => s.frontier!.wardens[v].owner === id);
    const w = mine.length ? pick(mine) : anyV();
    const acts: Action[] = [
      { type: 'rollDice' },
      { type: 'endTurn' },
      { type: 'passExtraBuild' },
      { type: 'buyFortune' },
      { type: 'buildWarden', vertex: rng.next() < 0.7 && wardenSpots(s, id).length ? pick(wardenSpots(s, id)) : anyV() },
      { type: 'activateWarden', vertex: w },
      { type: 'promoteWarden', vertex: w },
      { type: 'moveWarden', from: w, to: moveSpots(s, id, w).length ? pick(moveSpots(s, id, w)) : anyV() },
      { type: 'pushWarden', from: w, target: pushTargets(s, id, w).length ? pick(pushTargets(s, id, w)) : anyV() },
      { type: 'chaseRobber', vertex: w },
      { type: 'relocateWarden', vertex: rng.next() < 0.2 ? null : wardenSpots(s, id).length ? pick(wardenSpots(s, id)) : anyV() },
      { type: 'buildRampart', vertex: rampartSpots(s, id).length ? pick(rampartSpots(s, id)) : anyV() },
      { type: 'buyGuildLevel', guild: pick([...GUILDS]) },
      { type: 'loseTown', vertex: losableTowns(s, id).length ? pick(losableTowns(s, id)) : anyV() },
      { type: 'takeWellspring', resource: pick([...RESOURCES]) },
      { type: 'bankTrade', give: pick([...RESOURCES, ...GOODS]), get: pick([...RESOURCES, ...GOODS]) },
      { type: 'discard', cards: emptyCounts(), goods: emptyGoods() },
      { type: 'moveRaider', tile: rng.int(s.board.tiles.length) },
      { type: 'steal', victim: pick(s.players).id },
    ];
    const v = legalVillageSpots(s, id);
    const e = legalRoadSpots(s, id);
    const t = legalTownSpots(s, id);
    if (v.length) acts.push({ type: 'placeVillage', vertex: pick(v) }, { type: 'buildVillage', vertex: pick(v) });
    if (e.length) acts.push({ type: 'placeRoad', edge: pick(e) }, { type: 'buildRoad', edge: pick(e) }, { type: 'buildRoad', edge: pick(e) });
    if (t.length) acts.push({ type: 'buildTown', vertex: pick(t) });
    if (s.phase === 'discard' && s.pendingDiscards[id]) {
      // A real discard of the right size, mixing goods in.
      const cards = emptyCounts();
      const gd = emptyGoods();
      let need = s.pendingDiscards[id];
      for (const r of RESOURCES) while (need > 0 && cards[r] < me.hand[r]) cards[r]++, need--;
      for (const g of GOODS) while (need > 0 && gd[g] < me.frontier!.goods[g]) gd[g]++, need--;
      acts.push({ type: 'discard', cards, goods: gd });
    }
    let acted = false;
    for (const a of rng.shuffle(acts).slice(0, 14)) {
      try {
        s = applyAction(s, id, a, now);
        acted = true;
        break;
      } catch (err) {
        if (!(err instanceof GameError)) throw new Error(`${a.type} by ${id} in ${s.phase} crashed: ${err}`);
      }
    }
    if (!acted && rng.next() < 0.3) s = autoAct(s, now);
    check(s, goods);
  }
  return s;
}

describe.skipIf(!GAMES)('Frontier stress', () => {
  for (let n = 2; n <= 6; n++) {
    it(`bot games with ${n} players`, { timeout: 900_000 }, () => {
      for (let g = 0; g < GAMES; g++) {
        const seed = n * 1000 + g;
        const rng = new Rng(seed);
        const settings = randomSettings(rng, n);
        const rep = botGame(seed, n, settings);
        if (REPORT) appendFileSync(REPORT, JSON.stringify({ seed, settings: { p: settings.pointsToWin, fleet: settings.fleetLength, lock: settings.robberLock }, ...rep }) + '\n');
        expect(rep.ended, `seed ${seed}: ${n}-player bot game did not finish`).toBe(true);
      }
    });
    it(`random-move games with ${n} players`, { timeout: 900_000 }, () => {
      for (let g = 0; g < GAMES; g++) {
        const seed = n * 7000 + g;
        fuzzGame(seed, n, randomSettings(new Rng(seed), n), 3000);
      }
    });
  }

  it('a capital town is never lost in a raid, even when it is the only town', () => {
    for (let seed = 1; seed <= 30; seed++) {
      let s = createGame(people(3), { ...DEFAULT_SETTINGS, mode: 'frontier' }, seed, 0);
      while (s.phase === 'setup') s = autoAct(s, 10);
      const p = s.players[0];
      const town = Number(Object.entries(s.buildings).find(([, b]) => b.owner === p.id && b.kind === 'town')![0]);
      s.frontier!.capitals.order = { owner: p.id, vertex: town };
      p.frontier!.guilds.order = 4;
      expect(capitalAt(s, town)).toBe('order');
      expect(losableTowns(s, p.id)).toEqual([]);
    }
  });
});

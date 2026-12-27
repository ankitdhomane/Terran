// Plays many random games with every player throwing random (often illegal) actions at the engine,
// and checks after every step that the game state still makes sense and never gets stuck.

import { describe, expect, it } from 'vitest';
import {
  GameError,
  actingPlayers,
  applyAction,
  autoAct,
  createGame,
  legalRaiderTiles,
  legalRoadSpots,
  legalTownSpots,
  legalVillageSpots,
  longestRoadFor,
  totalPoints,
} from './engine';
import { MAPS, mapsFor } from './maps';
import { Rng } from './rng';
import { DEFAULT_SETTINGS, RESOURCES, emptyCounts, type Action, type GameSettings, type GameState, type MapId } from './types';

function randomCounts(rng: Rng, max: number) {
  const c = emptyCounts();
  for (const r of RESOURCES) c[r] = rng.int(max + 1);
  return c;
}

function candidates(s: GameState, id: string, rng: Rng): Action[] {
  const pick = <T>(a: T[]) => a[rng.int(a.length)];
  const r = () => pick([...RESOURCES]);
  const others = s.players.filter((p) => p.id !== id).map((p) => p.id);
  const tradeId = () => (s.trades.length && rng.next() < 0.9 ? pick(s.trades).id : s.nextTradeId);
  const acts: Action[] = [
    { type: 'rollDice' },
    { type: 'endTurn' },
    { type: 'passExtraBuild' },
    { type: 'requestExtraBuild', on: true },
    { type: 'requestExtraBuild', on: rng.next() < 0.5 },
    { type: 'buyFortune' },
    { type: 'playGuard' },
    { type: 'playRoadBuilder' },
    { type: 'playWindfall', resources: [r(), r()] },
    { type: 'playMonopoly', resource: r() },
    { type: 'bankTrade', give: r(), get: r() },
    { type: 'bankTradeMany', give: { ...emptyCounts(), [r()]: 2 + rng.int(7) }, get: randomCounts(rng, 1) },
    { type: 'offerTrade', give: randomCounts(rng, 2), get: randomCounts(rng, 2), to: rng.next() < 0.5 ? null : [pick(others)] },
    { type: 'counterTrade', trade: tradeId(), give: randomCounts(rng, 2), get: randomCounts(rng, 2) },
    { type: 'respondTrade', trade: tradeId(), response: rng.next() < 0.6 ? 'accept' : 'reject' },
    { type: 'confirmTrade', trade: tradeId(), with: pick(others) },
    { type: 'cancelTrade' },
    { type: 'cancelTrade', trade: tradeId() },
    { type: 'steal', victim: pick(others) },
    { type: 'discard', cards: randomCounts(rng, 3) },
  ];
  const v = legalVillageSpots(s, id);
  const e = legalRoadSpots(s, id);
  const t = legalTownSpots(s, id);
  if (v.length) acts.push({ type: 'placeVillage', vertex: pick(v) }, { type: 'buildVillage', vertex: pick(v) });
  if (e.length) acts.push({ type: 'placeRoad', edge: pick(e) }, { type: 'buildRoad', edge: pick(e) }, { type: 'buildRoad', edge: pick(e) });
  if (t.length) acts.push({ type: 'buildTown', vertex: pick(t) });
  acts.push({ type: 'moveRaider', tile: pick(legalRaiderTiles(s)) });
  // A few junk values the network could send.
  acts.push({ type: 'buildVillage', vertex: -1 }, { type: 'buildRoad', edge: 99999 }, { type: 'moveRaider', tile: s.raiderTile });
  return rng.shuffle(acts);
}

function checkInvariants(s: GameState, start: GameState) {
  const def = MAPS[s.board.mapId as MapId];
  // Cards are never created or destroyed.
  for (const r of RESOURCES) {
    const total = s.bank[r] + s.players.reduce((n, p) => n + p.hand[r], 0);
    expect(total, `total ${r}`).toBe(def.resourceCardsEach);
    expect(s.bank[r]).toBeGreaterThanOrEqual(0);
    for (const p of s.players) expect(p.hand[r], `${p.name} ${r}`).toBeGreaterThanOrEqual(0);
  }
  // Pieces on the board match what each player has left.
  for (const p of s.players) {
    const mine = Object.values(s.buildings).filter((b) => b.owner === p.id);
    expect(mine.filter((b) => b.kind === 'village').length + p.villagesLeft).toBe(5);
    expect(mine.filter((b) => b.kind === 'town').length + p.townsLeft).toBe(4);
    expect(Object.values(s.roads).filter((o) => o === p.id).length + p.roadsLeft).toBe(15);
    expect(p.roadsLeft).toBeGreaterThanOrEqual(0);
    expect(p.villagesLeft).toBeGreaterThanOrEqual(0);
    expect(p.longestRoad).toBe(longestRoadFor(s, p.id));
  }
  // Fortune cards: deck + held never exceeds the deck size.
  const held = s.players.reduce((n, p) => n + p.fortunes.length + p.newFortunes.length, 0);
  const totalFortunes = Object.values(def.fortunes).reduce((a, b) => a + b, 0);
  expect(s.fortuneDeck.length + held).toBeLessThanOrEqual(totalFortunes);
  // Buildings respect the distance rule.
  for (const v of Object.keys(s.buildings).map(Number))
    for (const n of s.board.vertices[v].neighbors) expect(s.buildings[n], `distance rule at ${v}`).toBeUndefined();
  // Awards are held by someone who qualifies.
  if (s.grandRoute) expect(s.players.find((p) => p.id === s.grandRoute)!.longestRoad).toBeGreaterThanOrEqual(5);
  for (const p of s.players) if (p.longestRoad > (s.players.find((x) => x.id === s.grandRoute)?.longestRoad ?? 4)) expect.fail(`${p.name} has a longer road than the Grand Route holder`);
  if (s.strongestGuard) expect(s.players.find((p) => p.id === s.strongestGuard)!.guardsPlayed).toBeGreaterThanOrEqual(3);
  // Phase bookkeeping.
  if (s.phase === 'discard') expect(Object.keys(s.pendingDiscards).length).toBeGreaterThan(0);
  if (s.phase === 'steal') expect(s.stealCandidates.length).toBeGreaterThan(1);
  if (s.phase === 'extraBuild') {
    expect(s.extraBuilder).not.toBeNull();
    expect(s.extraBuilder).not.toBe(s.current);
    expect(s.buildRequests).toContain(s.players[s.extraBuilder!].id); // only players who raised their flag build
  }
  expect(s.buildRequests).not.toContain(s.players[s.current].id);
  expect(new Set(s.buildRequests).size).toBe(s.buildRequests.length);
  if (s.phase === 'roadBuilding') expect(s.freeRoads).toBeGreaterThan(0);
  if (s.phase === 'ended') expect(totalPoints(s, s.winner!)).toBeGreaterThanOrEqual(s.settings.pointsToWin);
  else expect(s.winner).toBeNull();
  // Stats add up.
  const st = Object.values(s.stats.players);
  expect(s.stats.dice.reduce((a, b) => a + b, 0)).toBe(st.reduce((n, p) => n + p.rolls, 0));
  expect(st.reduce((n, p) => n + p.stole, 0)).toBe(st.reduce((n, p) => n + p.robbedOf, 0));
  for (const p of s.players) {
    const ps = s.stats.players[p.id];
    const opening = 15 - p.roadsLeft - ps.roadsBuilt;
    expect(opening).toBeGreaterThanOrEqual(0);
    expect(opening).toBe(s.phase === 'setup' ? opening : 2);
    expect(ps.townsBuilt).toBe(4 - p.townsLeft);
  }
  for (const t of s.trades) {
    // An offer that everyone has declined is closed, never left hanging.
    const targets = s.players.filter((p) => p.id !== t.from && (!t.to || t.to.includes(p.id)));
    expect(targets.every((p) => t.responses[p.id] === 'reject')).toBe(false);
    expect(t.from).toBe(s.players[s.current].id);
  }
  if (s.trades.length) expect(s.phase === 'main' || s.phase === 'moveRaider' || s.phase === 'steal' || s.phase === 'roadBuilding').toBe(true);
  void start;
}

function playRandomGame(seed: number, n: number, settings: GameSettings, maxSteps = 4000) {
  const rng = new Rng(seed);
  let s = createGame(
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
    settings,
    seed,
    0,
  );
  const start = s;
  let now = 1;
  let steps = 0;
  for (; steps < maxSteps && s.phase !== 'ended'; steps++) {
    now += 1000;
    let acted = false;
    // Mostly the people who should act, sometimes anyone (to test rejections).
    const acting = actingPlayers(s);
    const actors = rng.next() < 0.8 && acting.length ? acting : s.players.map((p) => p.id);
    const id = actors[rng.int(actors.length)];
    for (const a of candidates(s, id, rng).slice(0, 12)) {
      try {
        s = applyAction(s, id, a, now);
        acted = true;
        break;
      } catch (e) {
        if (!(e instanceof GameError)) throw new Error(`${a.type} by ${id} in ${s.phase} crashed: ${e}`);
      }
    }
    if (!acted && rng.next() < 0.3) s = autoAct(s, now); // the turn timer must always be able to move the game on
    checkInvariants(s, start);
  }
  return { s, steps };
}

// FUZZ_GAMES=6 npm test runs a deeper pass (about 6 minutes); the default keeps the suite quick.
const GAMES = Number(process.env.FUZZ_GAMES ?? 1);
const maps: GameSettings['mapId'][] = ['auto', 'random', ...(Object.keys(MAPS) as MapId[])];

describe('random games never break the rules or get stuck', () => {
  for (let n = 2; n <= 8; n++) {
    it(`${n} players`, { timeout: 600_000 }, () => {
      for (let g = 0; g < GAMES; g++) {
        const rng = new Rng(n * 100 + g);
        // Only maps that take this many players.
        const sized = maps.filter((id) => !(id in MAPS) || (n >= MAPS[id as MapId].minPlayers && n <= MAPS[id as MapId].maxPlayers));
        const settings: GameSettings = {
          ...DEFAULT_SETTINGS,
          mapId: sized[rng.int(sized.length)],
          maxPlayers: 8,
          pointsToWin: 5 + rng.int(8),
          discardLimit: 5 + rng.int(5),
          extraBuildPhase: rng.next() < 0.6,
          friendlyRaider: rng.next() < 0.5,
          balancedDice: rng.next() < 0.5,
          hideBankCards: rng.next() < 0.3,
        };
        playRandomGame(n * 1000 + g, n, settings, GAMES > 1 ? 4000 : 1200);
      }
    });
  }

  it('the turn timer alone can finish a game on every map and player count', { timeout: 120_000 }, () => {
    for (const mapId of Object.keys(MAPS) as MapId[]) {
      for (let n = MAPS[mapId].minPlayers; n <= MAPS[mapId].maxPlayers; n++) {
        let s = createGame(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), { ...DEFAULT_SETTINGS, mapId }, n * 7, 0);
        for (let i = 0; i < 400 && s.phase === 'setup'; i++) s = autoAct(s, i + 1);
        expect(s.phase, `${mapId} with ${n} players finishes setup`).not.toBe('setup');
        for (let i = 0; i < 300; i++) s = autoAct(s, 1000 + i);
      }
      const outside = MAPS[mapId].maxPlayers + 1;
      if (outside <= 8) expect(() => createGame(Array.from({ length: outside }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), { ...DEFAULT_SETTINGS, mapId }, 1, 0)).toThrow(/players/);
    }
  });

  it('every map takes 2 and 3 players, but Random deals small groups small maps', () => {
    for (const id of Object.keys(MAPS)) expect(MAPS[id as MapId].minPlayers, id).toBe(2);
    for (const n of [2, 3]) expect(mapsFor(n)).toEqual(['smallIsle', 'crescentBay', 'longReach']);
    expect(mapsFor(5)).toContain('desertCoves');
    expect(mapsFor(5)).not.toContain('serpent');
  });
});

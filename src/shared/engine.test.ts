import { describe, expect, it } from 'vitest';
import { buildGeometry, generateBoard, tileNeighbors } from './board';
import {
  applyAction,
  autoAct,
  bankCardsFor,
  createGame,
  nextTradeDeadline,
  tickTrades,
  TRADE_ANSWER_MS,
  legalRoadSpots,
  legalVillageSpots,
  longestRoadFor,
  totalPoints,
  viewFor,
} from './engine';
import { FIXED_TILES, MAPS, isLand, isRandomTile, tileLetters } from './maps';
import { Rng } from './rng';
import { DEFAULT_SETTINGS, RESOURCES, countTotal, emptyCounts, type GameSettings, type GameState, type MapId } from './types';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
const settings = (over: Partial<GameSettings> = {}): GameSettings => ({ ...DEFAULT_SETTINGS, ...over });

function finishSetup(s: GameState): GameState {
  while (s.phase === 'setup') s = autoAct(s, 1000);
  return s;
}

function totalCards(s: GameState) {
  return RESOURCES.reduce((sum, r) => sum + s.bank[r], 0) + s.players.reduce((sum, p) => sum + countTotal(p.hand), 0);
}

describe('maps', () => {
  for (const id of Object.keys(MAPS) as MapId[]) {
    const def = MAPS[id];
    it(`${def.name} has consistent counts`, () => {
      const letters = tileLetters(def);
      const tiles = letters.length;
      const random = letters.filter(isRandomTile).length;
      const fixedWaste = letters.filter((ch) => FIXED_TILES[ch] === 'wasteland').length;
      const terrain = [...Object.values(def.terrain), ...Object.values(def.fogTerrain ?? {})].reduce((a, b) => a + (b ?? 0), 0);
      expect(terrain).toBe(random);
      expect(def.numbers.length).toBe(tiles - (def.terrain.wasteland ?? 0) - fixedWaste);
      expect(def.numbers).not.toContain(7);
      expect(buildGeometry(def).tiles.length).toBe(tiles);
    });

    it(`${def.name} has one desert and one 2:1 harbor per resource at most, unless it is built around them`, () => {
      const DESERTS: Partial<Record<MapId, number>> = { goldBasin: 14, desertCoves: 3, mistwood: 2 };
      const b = generateBoard(id, new Rng(1));
      expect(b.tiles.filter((t) => t.terrain === 'wasteland')).toHaveLength(DESERTS[id] ?? 1);
      // Mistwood's lake trades timber and Gold Basin's coasts trade ore, on purpose.
      if (id === 'mistwood' || id === 'goldBasin') return;
      const twoForOne = b.harbors.flatMap((h) => h.resource ?? []);
      expect(new Set(twoForOne).size).toBe(twoForOne.length);
    });

    it(`${def.name} is one connected island drawn on a true hex grid`, () => {
      const cells = def.layout.flatMap((line, row) => [...line].flatMap((ch, col) => (isLand(ch) ? [[row, col]] : [])));
      // Every land character sits on the same checkerboard, or the hexes would overlap.
      expect(new Set(cells.map(([r, c]) => (r + c) % 2)).size).toBe(1);
      // Roads can't cross the sea, so all land must join up (a lone island tile, like Mistwood's, aside).
      const board = buildGeometry(def);
      const lone = board.tiles.filter((t) => tileNeighbors(board, t.id).length === 0);
      const start = board.tiles.find((t) => !lone.includes(t))!.vertices[0];
      const seen = new Set([start]);
      const todo = [start];
      while (todo.length) for (const n of board.vertices[todo.pop()!].neighbors) if (!seen.has(n)) seen.add(n), todo.push(n);
      expect(seen.size).toBe(board.vertices.length - lone.length * 6);
    });

    it(`${def.name} generates fair boards`, () => {
      for (let seed = 1; seed <= 20; seed++) {
        const b = generateBoard(id, new Rng(seed));
        expect(b.harbors.length).toBe(def.harbors.length + (def.lakeHarbors?.length ?? 0));
        const harborVertices = b.harbors.flatMap((h) => [b.edges[h.edge].a, b.edges[h.edge].b]);
        expect(new Set(harborVertices).size).toBe(harborVertices.length);
        // Harbors sit where two tiles meet.
        for (const h of b.harbors) expect(Math.max(b.vertices[b.edges[h.edge].a].tiles.length, b.vertices[b.edges[h.edge].b].tiles.length)).toBeGreaterThan(1);
        for (const t of b.tiles) {
          if (t.number !== 6 && t.number !== 8) continue;
          for (const n of tileNeighbors(b, t.id)) expect([6, 8]).not.toContain(b.tiles[n].number);
        }
      }
    });
  }
});

describe('setup', () => {
  it('uses snake order and pays out from the second village', () => {
    let s = createGame(people(3), settings(), 42);
    const order: string[] = [];
    while (s.phase === 'setup') {
      order.push(s.players[s.current].id);
      s = autoAct(s, 1000);
    }
    const ids = s.players.map((p) => p.id);
    expect(order).toEqual([ids[0], ids[1], ids[2], ids[2], ids[1], ids[0]]);
    expect(s.phase).toBe('roll');
    expect(s.current).toBe(0);
    for (const p of s.players) {
      expect(p.villagesLeft).toBe(3);
      expect(p.roadsLeft).toBe(13);
      expect(countTotal(p.hand)).toBeGreaterThan(0);
    }
  });

  it('enforces the distance rule', () => {
    let s = createGame(people(2), settings(), 7);
    const p = s.players[0].id;
    const v = 10;
    s = applyAction(s, p, { type: 'placeVillage', vertex: v });
    for (const n of s.board.vertices[v].neighbors) expect(legalVillageSpots(s, s.players[1].id)).not.toContain(n);
    expect(() => applyAction(s, p, { type: 'placeRoad', edge: 9999 })).toThrow();
  });
});

describe('turns', () => {
  it('keeps the total number of resource cards constant across a long random game', () => {
    for (const n of [2, 4, 6, 8]) {
      let s = finishSetup(createGame(people(n), settings({ turnTimerSeconds: 0 }), 100 + n));
      const start = totalCards(s);
      for (let i = 0; i < 400 && s.phase !== 'ended'; i++) {
        s = randomStep(s, i);
        expect(totalCards(s)).toBe(start);
      }
    }
  });

  it('makes players over the limit discard half on a 7', () => {
    let s = finishSetup(createGame(people(2), settings(), 5));
    const p1 = s.players[1];
    s.players[1].hand = { timber: 4, clay: 4, wool: 2, grain: 0, ore: 0 };
    // force a 7 by finding a seed that rolls it
    for (let seed = 0; seed < 500; seed++) {
      const t = applyAction({ ...s, rng: seed }, s.players[0].id, { type: 'rollDice' });
      if (t.dice![0] + t.dice![1] === 7) {
        s = t;
        break;
      }
    }
    expect(s.phase).toBe('discard');
    expect(s.pendingDiscards[p1.id]).toBe(5);
    expect(() =>
      applyAction(s, p1.id, { type: 'discard', cards: { ...emptyCounts(), timber: 4 } }),
    ).toThrow();
    s = applyAction(s, p1.id, { type: 'discard', cards: { ...emptyCounts(), timber: 4, clay: 1 } });
    expect(s.phase).toBe('moveRaider');
  });

  it('runs a special build phase at 5+ players only for players who raised their flag', () => {
    const fresh = () => {
      let s = finishSetup(createGame(people(5), settings({ extraBuildPhase: true }), 9));
      s = applyAction(s, s.players[0].id, { type: 'rollDice' });
      while (s.phase !== 'main') s = autoAct(s, 1000);
      return s;
    };
    // Nobody asked: the next turn starts straight away.
    let s = fresh();
    s = applyAction(s, s.players[0].id, { type: 'endTurn' });
    expect(s.phase).toBe('roll');
    expect(s.current).toBe(1);

    s = fresh();
    const [p0, p1, p2, p3, p4] = s.players;
    expect(() => applyAction(s, p0.id, { type: 'requestExtraBuild', on: true })).toThrow(/another player/);
    s = applyAction(s, p4.id, { type: 'requestExtraBuild', on: true });
    s = applyAction(s, p2.id, { type: 'requestExtraBuild', on: true });
    s = applyAction(s, p3.id, { type: 'requestExtraBuild', on: true });
    s = applyAction(s, p3.id, { type: 'requestExtraBuild', on: false }); // changed their mind
    expect(s.buildRequests.sort()).toEqual([p2.id, p4.id].sort());
    s = applyAction(s, p0.id, { type: 'endTurn' });
    expect(s.phase).toBe('extraBuild');
    expect(s.extraBuilder).toBe(2); // in turn order, not in the order they asked
    expect(() => applyAction(s, p1.id, { type: 'passExtraBuild' })).toThrow();
    s = applyAction(s, p2.id, { type: 'passExtraBuild' });
    expect(s.extraBuilder).toBe(4);
    s = applyAction(s, p4.id, { type: 'passExtraBuild' });
    expect(s.phase).toBe('roll');
    expect(s.current).toBe(1);
    expect(s.buildRequests).toEqual([]); // flags are lowered for the new turn

    let t = finishSetup(createGame(people(5), settings({ extraBuildPhase: false }), 9));
    expect(() => applyAction(t, t.players[1].id, { type: 'requestExtraBuild', on: true })).toThrow(/no special build/);
    t = applyAction(t, t.players[0].id, { type: 'rollDice' });
    while (t.phase !== 'main') t = autoAct(t, 1000);
    t = applyAction(t, t.players[0].id, { type: 'endTurn' });
    expect(t.phase).toBe('roll');
    const four = finishSetup(createGame(people(4), settings({ extraBuildPhase: true }), 9));
    expect(() => applyAction(four, four.players[1].id, { type: 'requestExtraBuild', on: true })).toThrow(/no special build/);
  });

  it('allows building but no trades, Fortune plays or wins in the special build phase', () => {
    let s = finishSetup(createGame(people(5), settings({ extraBuildPhase: true, pointsToWin: 3 }), 9));
    s = applyAction(s, s.players[0].id, { type: 'rollDice' });
    while (s.phase !== 'main') s = autoAct(s, 1000);
    const p1 = s.players[1];
    s = applyAction(s, p1.id, { type: 'requestExtraBuild', on: true });
    s = applyAction(s, s.players[0].id, { type: 'endTurn' });
    expect(s.extraBuilder).toBe(1);
    s.players[1].hand = { timber: 1, clay: 1, wool: 1, grain: 3, ore: 3 };
    s.players[1].fortunes = ['guard'];
    expect(() => applyAction(s, p1.id, { type: 'playGuard' })).toThrow();
    expect(() => applyAction(s, p1.id, { type: 'bankTrade', give: 'grain', get: 'timber' })).toThrow();
    expect(() => applyAction(s, p1.id, { type: 'offerTrade', give: { ...emptyCounts(), grain: 1 }, get: { ...emptyCounts(), clay: 1 }, to: null })).toThrow();
    // A town takes them to 3 points, the target, but the game only ends when their own turn starts.
    const town = Object.entries(s.buildings).find(([, b]) => b.owner === p1.id)![0];
    s = applyAction(s, p1.id, { type: 'buildTown', vertex: Number(town) });
    expect(s.phase).toBe('extraBuild');
    expect(s.winner).toBeNull();
  });
});

describe('building and awards', () => {
  it('charges costs and awards the Grand Route at 5 roads', () => {
    let s = finishSetup(createGame(people(2), settings(), 11));
    s = applyAction(s, s.players[0].id, { type: 'rollDice' });
    while (s.phase !== 'main') s = autoAct(s, 1000);
    const me = s.players[0];
    me.hand = { timber: 10, clay: 10, wool: 0, grain: 0, ore: 0 };
    expect(s.grandRoute).toBeNull();
    let guard = 0;
    while (s.grandRoute !== me.id && guard++ < 10) {
      // extend from the end of my current longest road where possible
      const spots = legalRoadSpots(s, me.id);
      let best = spots[0];
      let bestLen = -1;
      for (const e of spots) {
        const t = structuredClone(s);
        t.roads[e] = me.id;
        const len = longestRoadFor(t, me.id);
        if (len > bestLen) [best, bestLen] = [e, len];
      }
      s = applyAction(s, me.id, { type: 'buildRoad', edge: best });
    }
    expect(s.grandRoute).toBe(me.id);
    expect(longestRoadFor(s, me.id)).toBeGreaterThanOrEqual(5);
    expect(totalPoints(s, me.id)).toBe(4);
  });

  it('applies harbor rates in bank trades', () => {
    let s = finishSetup(createGame(people(2), settings(), 3));
    s = applyAction(s, s.players[0].id, { type: 'rollDice' });
    while (s.phase !== 'main') s = autoAct(s, 1000);
    const me = s.players[0];
    me.hand = { timber: 3, clay: 0, wool: 0, grain: 0, ore: 0 };
    expect(() => applyAction(s, me.id, { type: 'bankTrade', give: 'timber', get: 'ore' })).toThrow();
    me.hand.timber = 4;
    s = applyAction(s, me.id, { type: 'bankTrade', give: 'timber', get: 'ore' });
    expect(s.players[0].hand.ore).toBe(1);
  });

  it('trades several lots with the bank at once', () => {
    let s = finishSetup(createGame(people(2), settings(), 3));
    s = applyAction(s, s.players[0].id, { type: 'rollDice' });
    while (s.phase !== 'main') s = autoAct(s, 1000);
    const me = s.players[0];
    for (const v of s.board.vertices) v.harbor = null;
    const mine = Number(Object.entries(s.buildings).find(([, b]) => b.owner === me.id)![0]);
    s.board.harbors[0].resource = 'timber';
    s.board.vertices[mine].harbor = 0; // timber 2:1, the rest 4:1
    me.hand = { timber: 5, clay: 4, wool: 0, grain: 0, ore: 0 };
    s.bank = { timber: 5, clay: 5, wool: 5, grain: 5, ore: 5 };
    const c = (x: object) => ({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 0, ...x });
    const swap = (give: object, get: object) => applyAction(s, me.id, { type: 'bankTradeMany', give: c(give), get: c(get) });

    const a = swap({ timber: 4 }, { wool: 1, ore: 1 });
    expect(a.players[0].hand).toEqual(c({ timber: 1, clay: 4, wool: 1, ore: 1 }));
    expect(a.bank).toEqual({ timber: 9, clay: 5, wool: 4, grain: 5, ore: 4 });
    expect(a.stats!.players[me.id]).toMatchObject({ bankTrades: 2, cardsToBank: 4 });
    // Each card goes at its own rate, and two of the same card is fine.
    expect(swap({ timber: 2, clay: 4 }, { ore: 2 }).players[0].hand).toEqual(c({ timber: 3, ore: 2 }));

    expect(() => swap({ timber: 3 }, { ore: 1 })).toThrow(); // not a full lot
    expect(() => swap({ timber: 4 }, { ore: 1 })).toThrow(); // would waste two cards
    expect(() => swap({ timber: 2 }, { ore: 2 })).toThrow();
    expect(() => swap({ timber: 2, clay: 2 }, { ore: 1 })).toThrow(); // lots can't be mixed
    expect(() => swap({ timber: 6 }, { ore: 3 })).toThrow(); // more than held
    expect(() => swap({ timber: 4 }, { timber: 1, ore: 1 })).toThrow();
    expect(() => swap({}, {})).toThrow();
    s.bank.ore = 1;
    expect(() => swap({ timber: 4 }, { ore: 2 })).toThrow(/only 1 ore/);
  });

  it('counts bank cards from the rates of the given cards only', () => {
    const rates: Record<string, number> = { timber: 2, clay: 4 }; // no rate for goods, as in the Classic trade window
    expect(bankCardsFor({ timber: 4, clay: 4, wool: 0 }, (c) => rates[c])).toBe(3);
    expect(bankCardsFor({ timber: 3 }, (c) => rates[c])).toBeNull();
  });

  it('swaps cards in a player trade', () => {
    let s = finishSetup(createGame(people(3), settings(), 21));
    s = applyAction(s, s.players[0].id, { type: 'rollDice' });
    while (s.phase !== 'main') s = autoAct(s, 1000);
    const [a, b] = s.players;
    a.hand = { timber: 2, clay: 0, wool: 0, grain: 0, ore: 0 };
    b.hand = { timber: 0, clay: 0, wool: 0, grain: 0, ore: 1 };
    s = applyAction(s, a.id, {
      type: 'offerTrade',
      give: { ...emptyCounts(), timber: 2 },
      get: { ...emptyCounts(), ore: 1 },
      to: null,
    });
    s = applyAction(s, b.id, { type: 'respondTrade', trade: s.trades[0].id, response: 'accept' });
    s = applyAction(s, a.id, { type: 'confirmTrade', trade: s.trades[0].id, with: b.id });
    expect(s.players[0].hand).toEqual({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 1 });
    expect(s.players[1].hand).toEqual({ timber: 2, clay: 0, wool: 0, grain: 0, ore: 0 });
  });

  it('lets a player counter an offer and the offerer accept the counter', () => {
    let s = finishSetup(createGame(people(3), settings(), 21));
    s = applyAction(s, s.players[0].id, { type: 'rollDice' });
    while (s.phase !== 'main') s = autoAct(s, 1000);
    const [a, b] = s.players;
    a.hand = { timber: 2, clay: 0, wool: 0, grain: 0, ore: 0 };
    b.hand = { timber: 0, clay: 0, wool: 0, grain: 1, ore: 1 };
    s = applyAction(s, a.id, { type: 'offerTrade', give: { ...emptyCounts(), timber: 1 }, get: { ...emptyCounts(), ore: 1 }, to: null });
    // b wants 2 timber for the ore instead
    const id = s.trades[0].id;
    s = applyAction(s, b.id, { type: 'counterTrade', trade: id, give: { ...emptyCounts(), ore: 1 }, get: { ...emptyCounts(), timber: 2 } });
    expect(s.trades[0].responses[b.id]).toBe('counter');
    expect(() => applyAction(s, b.id, { type: 'counterTrade', trade: id, give: { ...emptyCounts(), clay: 1 }, get: { ...emptyCounts(), timber: 1 } })).toThrow();
    s = applyAction(s, a.id, { type: 'confirmTrade', trade: id, with: b.id });
    expect(s.players[0].hand).toEqual({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 1 });
    expect(s.players[1].hand).toEqual({ timber: 2, clay: 0, wool: 0, grain: 1, ore: 0 });
    expect(s.trades).toEqual([]);
  });

  it('ends the game when the current player reaches the target', () => {
    let s = finishSetup(createGame(people(2), settings({ pointsToWin: 3 }), 8));
    s = applyAction(s, s.players[0].id, { type: 'rollDice' });
    while (s.phase !== 'main') s = autoAct(s, 1000);
    const me = s.players[0];
    me.hand = { timber: 0, clay: 0, wool: 0, grain: 2, ore: 3 };
    const v = Number(Object.entries(s.buildings).find(([, b]) => b.owner === me.id)![0]);
    s = applyAction(s, me.id, { type: 'buildTown', vertex: v });
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe(me.id);
  });
});

describe('views', () => {
  it('hides other hands and the deck', () => {
    const s = finishSetup(createGame(people(3), settings({ hideBankCards: true }), 2));
    const v = viewFor(s, s.players[0].id);
    expect(v.players[1].hand).toEqual(emptyCounts());
    expect(v.handCounts[s.players[1].id]).toBe(countTotal(s.players[1].hand));
    expect(v.bank).toBeNull();
    expect((v as unknown as Record<string, unknown>).fortuneDeck).toBeUndefined();
  });
});

// A player that picks a random sensible action; used to fuzz the engine.
function randomStep(s: GameState, i: number): GameState {
  const rng = new Rng(i * 7919 + 1);
  const cur = s.players[s.current];
  if (s.phase === 'main' && rng.next() < 0.6) {
    const tries: (() => GameState)[] = [
      () => applyAction(s, cur.id, { type: 'buildVillage', vertex: legalVillageSpots(s, cur.id)[0] }),
      () => applyAction(s, cur.id, { type: 'buildRoad', edge: legalRoadSpots(s, cur.id)[rng.int(5)] }),
      () => applyAction(s, cur.id, { type: 'buildTown', vertex: Number(Object.keys(s.buildings).find((v) => s.buildings[+v].owner === cur.id && s.buildings[+v].kind === 'village')) }),
      () => applyAction(s, cur.id, { type: 'buyFortune' }),
      () => applyAction(s, cur.id, { type: 'playGuard' }),
      () => applyAction(s, cur.id, { type: 'playMonopoly', resource: 'ore' }),
      () => applyAction(s, cur.id, { type: 'playWindfall', resources: ['ore', 'grain'] }),
      () => applyAction(s, cur.id, { type: 'playRoadBuilder' }),
      () => applyAction(s, cur.id, { type: 'bankTrade', give: RESOURCES[rng.int(5)], get: RESOURCES[rng.int(5)] }),
    ];
    for (const t of rng.shuffle(tries)) {
      try {
        return t();
      } catch {
        /* not legal right now, try another */
      }
    }
  }
  if (s.phase === 'roadBuilding') {
    const spots = legalRoadSpots(s, cur.id);
    return applyAction(s, cur.id, { type: 'buildRoad', edge: spots[0] });
  }
  return autoAct(s, 1000 + i);
}

describe('fixes from the 2026-12-19 audit', () => {
  const toMain = (s: GameState) => {
    s = applyAction(s, s.players[s.current].id, { type: 'rollDice' });
    while (s.phase !== 'main') s = autoAct(s, 1000);
    return s;
  };

  it('lets you play a Fortune card bought in the extra build phase on your next turn', () => {
    let s = toMain(finishSetup(createGame(people(5), settings({ extraBuildPhase: true }), 9)));
    s = applyAction(s, s.players[1].id, { type: 'requestExtraBuild', on: true });
    s = applyAction(s, s.players[0].id, { type: 'endTurn' });
    expect(s.extraBuilder).toBe(1);
    const p1 = s.players[1];
    p1.hand = { timber: 0, clay: 0, wool: 1, grain: 1, ore: 1 };
    s.fortuneDeck.push('roadBuilder');
    s = applyAction(s, p1.id, { type: 'buyFortune' });
    expect(s.players[1].newFortunes).toEqual(['roadBuilder']);
    s = applyAction(s, p1.id, { type: 'passExtraBuild' });
    expect(s.current).toBe(1);
    expect(s.players[1].fortunes).toContain('roadBuilder');
    expect(s.players[1].newFortunes).toEqual([]);
    s = toMain(s);
    s = applyAction(s, p1.id, { type: 'playRoadBuilder' });
    expect(s.phase).toBe('roadBuilding');
  });

  it('still makes a card bought on your own turn wait until your next turn', () => {
    let s = toMain(finishSetup(createGame(people(3), settings(), 4)));
    const me = s.players[0];
    me.hand = { timber: 0, clay: 0, wool: 1, grain: 1, ore: 1 };
    s.fortuneDeck.push('monopoly');
    s = applyAction(s, me.id, { type: 'buyFortune' });
    expect(() => applyAction(s, me.id, { type: 'playMonopoly', resource: 'ore' })).toThrow();
  });

  it('refuses trades that give and get the same resource, or go to nobody', () => {
    let s = toMain(finishSetup(createGame(people(3), settings(), 21)));
    const me = s.players[0];
    me.hand = { timber: 2, clay: 1, wool: 0, grain: 0, ore: 0 };
    const c = (x: Partial<typeof me.hand>) => ({ ...emptyCounts(), ...x });
    expect(() => applyAction(s, me.id, { type: 'offerTrade', give: c({ timber: 1 }), get: c({ timber: 1, ore: 1 }), to: null })).toThrow(/same card/);
    expect(() => applyAction(s, me.id, { type: 'offerTrade', give: c({ timber: 1 }), get: c({ ore: 1 }), to: [me.id] })).toThrow(/at least one/);
    const other = s.players[1];
    other.hand = c({ ore: 1, wool: 1 });
    s = applyAction(s, me.id, { type: 'offerTrade', give: c({ timber: 1 }), get: c({ ore: 1 }), to: null });
    expect(() => applyAction(s, other.id, { type: 'counterTrade', trade: s.trades[0].id, give: c({ ore: 1 }), get: c({ ore: 1 }) })).toThrow(/same card/);
  });

  it('does not let a trade go through while the Raider is being moved', () => {
    let s = toMain(finishSetup(createGame(people(3), settings(), 21)));
    const [a, b] = s.players;
    a.hand = { timber: 1, clay: 0, wool: 0, grain: 0, ore: 0 };
    a.fortunes = ['guard'];
    b.hand = { timber: 0, clay: 0, wool: 0, grain: 0, ore: 1 };
    s = applyAction(s, a.id, { type: 'offerTrade', give: { ...emptyCounts(), timber: 1 }, get: { ...emptyCounts(), ore: 1 }, to: null });
    const id = s.trades[0].id;
    s = applyAction(s, b.id, { type: 'respondTrade', trade: id, response: 'accept' });
    s = applyAction(s, a.id, { type: 'playGuard' });
    expect(s.phase).toBe('moveRaider');
    expect(() => applyAction(s, a.id, { type: 'confirmTrade', trade: id, with: b.id })).toThrow();
  });
});

describe('playtest fixes 2026-12-20', () => {
  const toMain = (s: GameState) => {
    s = applyAction(s, s.players[s.current].id, { type: 'rollDice' }, 1000);
    while (s.phase !== 'main') s = autoAct(s, 1000);
    return s;
  };
  const c = (x: Partial<GameState['players'][0]['hand']>) => ({ ...emptyCounts(), ...x });

  it('keeps several offers open at once, each answered on its own', () => {
    let s = toMain(finishSetup(createGame(people(3), settings(), 21)));
    const [a, b, d] = s.players;
    a.hand = c({ timber: 2, clay: 2 });
    b.hand = c({ ore: 1 });
    d.hand = c({ wool: 1 });
    s = applyAction(s, a.id, { type: 'offerTrade', give: c({ timber: 1 }), get: c({ ore: 1 }), to: null }, 2000);
    s = applyAction(s, a.id, { type: 'offerTrade', give: c({ clay: 1 }), get: c({ wool: 1 }), to: null }, 2100);
    expect(s.trades.map((t) => t.id)).toHaveLength(2);
    const [first, second] = s.trades;
    s = applyAction(s, d.id, { type: 'respondTrade', trade: second.id, response: 'accept' }, 2200);
    s = applyAction(s, a.id, { type: 'confirmTrade', trade: second.id, with: d.id }, 2300);
    expect(s.trades.map((t) => t.id)).toEqual([first.id]);
    expect(s.players[2].hand).toEqual(c({ clay: 1 }));
    s = applyAction(s, a.id, { type: 'cancelTrade', trade: first.id }, 2400);
    expect(s.trades).toEqual([]);
  });

  it('lets answers change until the offerer confirms, and closes an offer everyone declined', () => {
    let s = toMain(finishSetup(createGame(people(3), settings(), 21)));
    const [a, b, d] = s.players;
    a.hand = c({ timber: 1 });
    b.hand = c({ ore: 1 });
    d.hand = c({ ore: 1 });
    s = applyAction(s, a.id, { type: 'offerTrade', give: c({ timber: 1 }), get: c({ ore: 1 }), to: null }, 2000);
    const id = s.trades[0].id;
    s = applyAction(s, b.id, { type: 'respondTrade', trade: id, response: 'reject' }, 2100);
    s = applyAction(s, b.id, { type: 'respondTrade', trade: id, response: 'accept' }, 2200); // changed their mind
    expect(s.trades[0].responses[b.id]).toBe('accept');
    s = applyAction(s, b.id, { type: 'respondTrade', trade: id, response: 'reject' }, 2300);
    s = applyAction(s, d.id, { type: 'respondTrade', trade: id, response: 'reject' }, 2400);
    expect(s.trades).toEqual([]); // everyone declined
  });

  it('counts players who do not answer in time as declining', () => {
    let s = toMain(finishSetup(createGame(people(3), settings(), 21)));
    const [a, b] = s.players;
    a.hand = c({ timber: 1 });
    b.hand = c({ ore: 1 });
    s = applyAction(s, a.id, { type: 'offerTrade', give: c({ timber: 1 }), get: c({ ore: 1 }), to: null }, 2000);
    expect(nextTradeDeadline(s)).toBe(2000 + TRADE_ANSWER_MS);
    s = applyAction(s, b.id, { type: 'respondTrade', trade: s.trades[0].id, response: 'accept' }, 2500);
    expect(tickTrades(s, 2000 + TRADE_ANSWER_MS - 1)).toBe(s);
    s = tickTrades(s, 2000 + TRADE_ANSWER_MS);
    // The silent player now declines, but the offer stays because b accepted.
    expect(s.trades[0].responses[s.players[2].id]).toBe('reject');
    expect(nextTradeDeadline(s)).toBeNull();
    // b can still change their mind after the clock ran out, which closes the offer.
    s = applyAction(s, b.id, { type: 'respondTrade', trade: s.trades[0].id, response: 'reject' }, 20_000);
    expect(s.trades).toEqual([]);

    s = applyAction(s, a.id, { type: 'offerTrade', give: c({ timber: 1 }), get: c({ ore: 1 }), to: null }, 30_000);
    s = tickTrades(s, 30_000 + TRADE_ANSWER_MS);
    expect(s.trades).toEqual([]); // nobody answered
  });

  it('sends an offer out even if nobody it goes to could accept (a refusal would reveal their hands)', () => {
    let s = toMain(finishSetup(createGame(people(3), settings(), 21)));
    const [a, b, d] = s.players;
    a.hand = c({ timber: 1 });
    b.hand = c({ ore: 1 });
    d.hand = c({});
    expect(applyAction(s, a.id, { type: 'offerTrade', give: c({ timber: 1 }), get: c({ wool: 1 }), to: null }, 2000).trades).toHaveLength(1);
    expect(applyAction(s, a.id, { type: 'offerTrade', give: c({ timber: 1 }), get: c({ ore: 1 }), to: [d.id] }, 2000).trades).toHaveLength(1);
  });

  it('moves the Raider towards the leader when time runs out, never onto your own buildings', () => {
    let hits = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = toMain(finishSetup(createGame(people(4), settings(), seed)));
      s.players[0].fortunes = ['guard'];
      s = applyAction(s, s.players[0].id, { type: 'playGuard' }, 2000);
      const leader = s.players[2];
      for (const b of Object.values(s.buildings)) if (b.owner === leader.id) b.kind = 'town'; // 4 points: the clear leader
      const t = autoAct(s, 3000 + seed).raiderTile;
      const owners = s.board.tiles[t].vertices.map((v) => s.buildings[v]?.owner).filter(Boolean);
      expect(owners).not.toContain(s.players[0].id);
      if (owners.includes(leader.id)) hits++;
    }
    expect(hits).toBeGreaterThan(5);
  });
});

describe('highlights in the stats', () => {
  it('tracks each player\'s best roll and longest run of rolls with nothing', () => {
    let s = finishSetup(createGame(people(3), settings({ balancedDice: true }), 7, 0));
    const roll = (total: number) => {
      const a = Math.max(1, total - 6);
      s = applyAction({ ...s, diceDeck: [a * 10 + (total - a)] }, s.players[s.current].id, { type: 'rollDice' }, 1000);
      if (s.phase === 'main') s = applyAction(s, s.players[s.current].id, { type: 'endTurn' }, 1000);
    };
    const id = s.players[0].id;
    // A total that pays nobody: one with no tile, like 2 or 12 if missing, else a number with no buildings.
    const pays = (n: number) => s.board.tiles.some((t) => t.number === n && t.vertices.some((v) => s.buildings[v]));
    const dry = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].find((n) => !pays(n));
    const wet = s.board.tiles.find((t) => t.number !== null && t.vertices.some((v) => s.buildings[v]?.owner === id) && t.id !== s.raiderTile)!.number!;
    if (dry) {
      roll(dry);
      roll(dry);
      expect(s.stats.players[id].drought).toBe(2);
    }
    roll(wet);
    expect(s.stats.players[id].bestRoll).toBeGreaterThan(0);
    expect(s.stats.players[id].drought).toBe(0);
    expect(s.stats.players[id].longestDrought).toBe(dry ? 2 : 0);
  });
});

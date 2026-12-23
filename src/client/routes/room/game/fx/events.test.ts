import { describe, expect, it } from 'vitest';
import { applyAction, autoAct, createGame, legalRoadSpots, legalVillageSpots, viewFor } from '@shared/engine';
import { rampartSpots, wardenSpots } from '@shared/frontier';
import { DEFAULT_SETTINGS, emptyCounts, type GameState } from '@shared/types';
import { diffViews } from './events';

const players = [
  { id: 'p0', name: 'Ana' },
  { id: 'p1', name: 'Ben' },
  { id: 'p2', name: 'Cy' },
];
const start = () => createGame(players, { ...DEFAULT_SETTINGS }, 7, 1000);
const clone = (s: GameState): GameState => structuredClone(s);

function finishSetup(s: GameState) {
  while (s.phase === 'setup') s = autoAct(s, 1000);
  return s;
}

describe('diffViews', () => {
  it('is quiet on the first view', () => {
    expect(diffViews(null, viewFor(start(), 'p0'))).toEqual([]);
  });

  it('pops a new village and road during setup, then tells the next player it is their turn', () => {
    let s = start();
    const first = s.players[s.current].id;
    const next = s.players[(s.current + 1) % s.players.length].id;
    const v0 = viewFor(s, next);
    s = applyAction(s, first, { type: 'placeVillage', vertex: legalVillageSpots(s, first)[0] }, 1000);
    const v1 = viewFor(s, next);
    expect(diffViews(v0, v1)).toEqual([{ type: 'build', kind: 'village', vertex: expect.any(Number), owner: first }]);
    s = applyAction(s, first, { type: 'placeRoad', edge: legalRoadSpots(s, first)[0] }, 1000);
    expect(diffViews(v1, viewFor(s, next)).map((e) => e.type)).toEqual(['build', 'yourTurn']);
  });

  it('reports a roll with the producing tiles and flies cards to the owners of nearby buildings', () => {
    const s = finishSetup(start());
    const me = s.players[s.current].id;
    for (let tries = 0; tries < 40; tries++) {
      const before = clone(s);
      const after = applyAction(clone(s), me, { type: 'rollDice' }, 2000 + tries);
      if (!after.dice || after.dice[0] + after.dice[1] === 7) {
        s.rng = after.rng;
        continue;
      }
      const events = diffViews(viewFor(before, me), viewFor(after, me));
      expect(events[0]).toMatchObject({ type: 'roll', total: after.dice[0] + after.dice[1] });
      const produce = events.find((e) => e.type === 'produce');
      const gained = after.players.find((p) => p.id === me)!;
      const had = before.players.find((p) => p.id === me)!;
      const mine = produce && produce.type === 'produce' ? produce.gains.filter((g) => g.player === me).length : 0;
      const total = Object.keys(emptyCounts()).reduce((n, r) => n + gained.hand[r as 'ore'] - had.hand[r as 'ore'], 0);
      expect(mine).toBe(total);
      if (mine) return;
      s.rng = after.rng;
    }
  });

  it('reports a finished player-to-player trade with its terms', () => {
    let s = finishSetup(start());
    const me = s.players[s.current].id;
    s = applyAction(s, me, { type: 'rollDice' }, 2000);
    while (s.phase !== 'main') s = autoAct(s, 3000);
    const other = s.players.find((p) => p.id !== me)!;
    const mine = s.players.find((p) => p.id === me)!;
    const give = Object.keys(mine.hand).find((r) => mine.hand[r as 'ore'] > 0) as 'ore';
    const get = Object.keys(other.hand).find((r) => other.hand[r as 'ore'] > 0) as 'ore';
    if (!give || !get) return;
    const before = viewFor(s, other.id);
    s = applyAction(s, me, { type: 'offerTrade', give: { ...emptyCounts(), [give]: 1 }, get: { ...emptyCounts(), [get]: 1 }, to: null }, 3000);
    const offered = viewFor(s, other.id);
    s = applyAction(s, other.id, { type: 'respondTrade', trade: s.trades[0].id, response: 'accept' }, 3001);
    const v1 = viewFor(s, me);
    s = applyAction(s, me, { type: 'confirmTrade', trade: s.trades[0].id, with: other.id }, 3002);
    expect(diffViews(v1, viewFor(s, me))).toContainEqual(expect.objectContaining({ type: 'tradeDone', from: me, with: other.id }));
    expect(diffViews(before, offered)).toContainEqual({ type: 'offer' });
  });
});

describe('diffViews log moments', () => {
  it('spots a fortune purchase, a bank trade and a steal from the log', () => {
    const s = finishSetup(start());
    const me = s.players[s.current];
    const other = s.players.find((p) => p.id !== me.id)!;
    const before = viewFor(s, me.id);
    const after = structuredClone(s);
    after.log.push(
      { t: 5000, player: me.id, text: `${me.name} buys a Fortune card.` },
      { t: 5001, player: me.id, text: `${me.name} trades 4 ore with the bank for 1 wool.` },
      { t: 5001, player: other.id, text: `${other.name} trades 2 timber + 4 ore with the bank for 1 wool + 1 grain.` },
      { t: 5002, text: `${me.name} steals a card from ${other.name}.` },
    );
    const types = diffViews(before, viewFor(after, me.id));
    expect(types).toContainEqual({ type: 'fortuneBuy', player: me.id });
    expect(types).toContainEqual({ type: 'bank', player: me.id });
    expect(types).toContainEqual({ type: 'bank', player: other.id });
    expect(types).toContainEqual({ type: 'steal', thief: me.id, victim: other.id });
  });

  it('reports an award when the Grand Route changes hands', () => {
    const s = finishSetup(start());
    const before = viewFor(s, 'p0');
    const after = structuredClone(s);
    after.grandRoute = 'p1';
    expect(diffViews(before, viewFor(after, 'p0'))).toContainEqual({ type: 'award', player: 'p1', kind: 'route' });
  });
});

describe('Frontier moments', () => {
  const frontier = () => finishSetup(createGame(players, { ...DEFAULT_SETTINGS, mode: 'frontier' }, 7, 1000));

  it('hears a warden placed and activated, and a rampart built', () => {
    let s = frontier();
    s.phase = 'main';
    s.hasRolled = true;
    const me = s.players[s.current];
    me.hand = { timber: 0, clay: 4, wool: 2, grain: 2, ore: 2 };
    const v0 = viewFor(s, 'p0');
    const spot = wardenSpots(s, me.id)[0];
    s = applyAction(s, me.id, { type: 'buildWarden', vertex: spot }, 1000);
    const v1 = viewFor(s, 'p0');
    expect(diffViews(v0, v1)).toContainEqual({ type: 'warden', player: me.id, kind: 'place' });
    s = applyAction(s, me.id, { type: 'activateWarden', vertex: spot }, 1000);
    const v2 = viewFor(s, 'p0');
    expect(diffViews(v1, v2)).toContainEqual({ type: 'warden', player: me.id, kind: 'activate' });
    const town = rampartSpots(s, me.id)[0];
    s = applyAction(s, me.id, { type: 'buildRampart', vertex: town }, 1000);
    expect(diffViews(v2, viewFor(s, 'p0'))).toContainEqual({ type: 'rampart', player: me.id, vertex: town });
  });

  it('hears a town lost to the raiders', () => {
    let s = frontier();
    const p = s.players[1];
    const town = Number(Object.entries(s.buildings).find(([, b]) => b.owner === p.id && b.kind === 'town')![0]);
    s.phase = 'raidLoss';
    s.frontier!.pendingLoss = [p.id];
    s.frontier!.pendingRoll = 5;
    const v0 = viewFor(s, 'p0');
    s = applyAction(s, p.id, { type: 'loseTown', vertex: town }, 1000);
    expect(diffViews(v0, viewFor(s, 'p0'))).toContainEqual({ type: 'townLost', player: p.id, vertex: town });
  });
  it('hears a Capital raised or taken over', () => {
    const s = frontier();
    const town = Number(Object.entries(s.buildings).find(([, b]) => b.owner === 'p1' && b.kind === 'town')![0]);
    const v0 = viewFor(s, 'p0');
    s.frontier!.capitals.order = { owner: 'p1', vertex: town };
    const v1 = viewFor(s, 'p0');
    expect(diffViews(v0, v1)).toContainEqual({ type: 'capital', player: 'p1', vertex: town });
    expect(diffViews(v1, viewFor(s, 'p0')).filter((e) => e.type === 'capital')).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { applyAction, autoAct, createGame, legalRoadSpots, legalVillageSpots, viewFor } from '@shared/engine';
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
    s = applyAction(s, other.id, { type: 'respondTrade', response: 'accept' }, 3001);
    const v1 = viewFor(s, me);
    s = applyAction(s, me, { type: 'confirmTrade', with: other.id }, 3002);
    expect(diffViews(v1, viewFor(s, me))).toContainEqual(expect.objectContaining({ type: 'tradeDone', from: me, with: other.id }));
    expect(diffViews(before, offered)).toContainEqual({ type: 'offer' });
  });
});

import { describe, expect, it } from 'vitest';
import { applyAction, autoAct, createGame } from './engine';
import { GameError } from './errors';
import { DEFAULT_SETTINGS, RESOURCES, countTotal, type Action, type GameState } from './types';
import { parseAction } from './validate';

const cheat = (a: unknown) => a as Action;

function mainPhaseGame(): GameState {
  let s = createGame(
    [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ],
    DEFAULT_SETTINGS,
    7,
  );
  while (s.phase !== 'main') s = autoAct(s, 1000);
  return s;
}

describe('parseAction', () => {
  it('accepts well-formed actions and drops unknown fields', () => {
    expect(parseAction({ type: 'buildRoad', edge: 3, extra: 'x' })).toEqual({ type: 'buildRoad', edge: 3 });
    expect(parseAction({ type: 'offerTrade', give: { ore: 1 }, get: { wool: 2, gold: 5 } })).toEqual({
      type: 'offerTrade',
      give: { timber: 0, clay: 0, wool: 0, grain: 0, ore: 1 },
      get: { timber: 0, clay: 0, wool: 2, grain: 0, ore: 0 },
      to: null,
    });
  });

  it.each([
    null,
    'endTurn',
    [],
    { type: 'nope' },
    { type: 'buildRoad', edge: '3' },
    { type: 'buildVillage', vertex: 1.5 },
    { type: 'discard', cards: { ore: -1 } },
    { type: 'discard', cards: { ore: 'lots' } },
    { type: 'discard' },
    { type: 'playWindfall', resources: ['ore'] },
    { type: 'playWindfall', resources: ['ore', 'ore', 'ore'] },
    { type: 'playWindfall', resources: ['ore', 'gold'] },
    { type: 'playMonopoly', resource: 'gold' },
    { type: 'bankTrade', give: 'ore', get: 'gold' },
    { type: 'bankTrade', give: 'toString', get: 'ore' },
    { type: 'bankTradeMany', give: { ore: -4 }, get: { wool: 1 } },
    { type: 'bankTradeMany', give: { ore: 4 }, get: { wool: 0.5 } },
    { type: 'offerTrade', give: {}, get: {}, to: 'b' },
    { type: 'respondTrade', response: 'maybe' },
    { type: 'confirmTrade', with: 42 },
    { type: 'steal', victim: '' },
  ])('rejects %j', (input) => {
    expect(() => parseAction(input)).toThrow(GameError);
  });
});

describe('the engine refuses tampered actions', () => {
  it('gives exactly 2 cards for Windfall, never more', () => {
    const s = mainPhaseGame();
    const me = s.players[s.current];
    me.fortunes.push('windfall');
    expect(() => applyAction(s, me.id, cheat({ type: 'playWindfall', resources: ['ore', 'ore', 'ore', 'ore', 'ore'] }))).toThrow(GameError);
    const after = applyAction(s, me.id, { type: 'playWindfall', resources: ['ore', 'grain'] });
    expect(countTotal(after.players[after.current].hand) - countTotal(me.hand)).toBe(2);
  });

  it('does not let a bank trade create an unknown resource', () => {
    const s = mainPhaseGame();
    const me = s.players[s.current];
    me.hand.ore = 4;
    expect(() => applyAction(s, me.id, cheat({ type: 'bankTrade', give: 'ore', get: 'gold' }))).toThrow(GameError);
  });

  it('keeps stray fields out of the stored trade offer', () => {
    const s = mainPhaseGame();
    const me = s.players[s.current];
    me.hand.ore = 1;
    s.players.find((p) => p.id !== me.id)!.hand.wool = 1;
    const after = applyAction(s, me.id, cheat({ type: 'offerTrade', give: { ore: 1, junk: 'x' }, get: { wool: 1 }, to: null }));
    expect(Object.keys(after.trades[0].give).sort()).toEqual([...RESOURCES].sort());
  });
});

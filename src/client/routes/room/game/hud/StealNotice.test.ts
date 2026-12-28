import { describe, expect, it } from 'vitest';
import { applyAction, autoAct, createGame, viewFor } from '@shared/engine';
import { DEFAULT_SETTINGS, type GameState } from '@shared/types';
import { onlyVictim } from './StealNotice';

/** A game where p0 is about to move the Raider to a tile with p1 and p2 on it; only `withCards` hold anything. */
function robbing(withCards: string[]): { s: GameState; tile: number } {
  let s = createGame(['p0', 'p1', 'p2'].map((id, i) => ({ id, name: `Player ${i}`, color: '#000' })), DEFAULT_SETTINGS, 7, 1000);
  while (s.phase === 'setup') s = autoAct(s, 1000);
  s = structuredClone(s);
  const tile = s.board.tiles.find((t) => t.id !== s.raiderTile)!;
  for (const v of tile.vertices) delete s.buildings[v];
  s.buildings[tile.vertices[0]] = { owner: 'p1', kind: 'village' };
  s.buildings[tile.vertices[2]] = { owner: 'p2', kind: 'village' };
  for (const p of s.players) {
    for (const r of Object.keys(p.hand)) p.hand[r as 'ore'] = 0;
    if (withCards.includes(p.id)) p.hand.ore = 2;
  }
  s.current = s.players.findIndex((p) => p.id === 'p0');
  s.phase = 'moveRaider';
  s.afterRaider = 'main';
  s.hasRolled = true;
  return { s, tile: tile.id };
}

describe('onlyVictim', () => {
  it('names the only player with cards, and only to the thief', () => {
    const { s, tile } = robbing(['p1']);
    const after = applyAction(s, 'p0', { type: 'moveRaider', tile }, 2000);
    expect(after.phase).toBe('main');
    expect(onlyVictim(viewFor(s, 'p0'), viewFor(after, 'p0'))).toBe('Player 1');
    expect(onlyVictim(viewFor(s, 'p1'), viewFor(after, 'p1'))).toBeNull();
  });

  it('stays quiet when you chose, or when nobody had cards', () => {
    const two = robbing(['p1', 'p2']);
    const asked = applyAction(two.s, 'p0', { type: 'moveRaider', tile: two.tile }, 2000);
    expect(asked.phase).toBe('steal');
    const chosen = applyAction(asked, 'p0', { type: 'steal', victim: 'p2' }, 3000);
    expect(onlyVictim(viewFor(two.s, 'p0'), viewFor(asked, 'p0'))).toBeNull();
    expect(onlyVictim(viewFor(asked, 'p0'), viewFor(chosen, 'p0'))).toBeNull();
    const none = robbing([]);
    expect(onlyVictim(viewFor(none.s, 'p0'), viewFor(applyAction(none.s, 'p0', { type: 'moveRaider', tile: none.tile }, 2000), 'p0'))).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { GameError, actingPlayers, applyAction, autoAct, createGame, viewFor } from '@shared/engine';
import { DEFAULT_SETTINGS, GOODS, GUILDS, emptyGoods, type GameSettings, type GameState } from '@shared/types';
import { botAction } from '../../../../../server/bot';
import { pointSources, pointsBreakdown } from './points';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));

/** Bots play a whole game; returns the end state and what the test saw happen along the way. */
function play(settings: GameSettings, n: number, seed: number) {
  let s: GameState = createGame(people(n), settings, seed, 0);
  const seen = { cardsPlayed: 0, townsLost: 0 };
  let now = 1;
  for (let step = 0; step < 60000 && s.phase !== 'ended'; step++) {
    now += 500;
    const actor = [...actingPlayers(s), ...s.players.map((p) => p.id)].find((id) => botAction(s, id));
    const a = actor ? botAction(s, actor) : null;
    const before = s;
    try {
      s = actor && a ? applyAction(s, actor, a, now) : autoAct(s, now);
    } catch (e) {
      if (!(e instanceof GameError)) throw e;
      s = autoAct(s, now);
    }
    if (a?.type === 'playGuildCard' && s !== before) seen.cardsPlayed++;
    if (s.frontier) {
      seen.townsLost += Object.entries(before.buildings).filter(([v, b]) => b.kind === 'town' && s.buildings[+v] && s.buildings[+v].kind !== 'town').length;
    }
  }
  expect(s.phase).toBe('ended');
  return { s, seen };
}

const classic: GameSettings = { ...DEFAULT_SETTINGS, mode: 'classic', pointsToWin: 10 };
const frontier: GameSettings = { ...DEFAULT_SETTINGS, mode: 'frontier', pointsToWin: 10 };

describe('results: where the points came from', () => {
  for (const [name, settings, n] of [
    ['Classic', classic, 4],
    ['Frontier', frontier, 3],
  ] as const) {
    it(`${name}: the parts add up to every player's score`, () => {
      for (const seed of [11, 12]) {
        const { s } = play(settings, n, seed);
        const v = viewFor(s, 'p0');
        const sources = pointSources(v);
        for (const p of v.players) {
          const parts = pointsBreakdown(v, p.id);
          expect(sources.reduce((t, src) => t + parts[src.key].points, 0), `${name} seed ${seed} ${p.id}`).toBe(v.points[p.id]);
        }
      }
    });
  }

  it('Frontier records goods, Guild cards, raids and towns lost', () => {
    const { s, seen } = play(frontier, 3, 21);
    const f = s.frontier!;
    const stats = Object.values(s.stats.players);
    const played = stats.reduce((t, st) => t + Object.values(st.guildPlayed ?? {}).reduce((a, b) => a + (b ?? 0), 0), 0);
    expect(played).toBe(seen.cardsPlayed);
    // Every card drawn is still held, or was played or discarded back under its deck.
    const drawn = stats.reduce((t, st) => t + GUILDS.reduce((u, g) => u + (st.guildDrawn?.[g] ?? 0), 0), 0);
    const held = s.players.reduce((t, p) => t + p.frontier!.cards!.length + p.frontier!.pointCards!.length, 0);
    expect(drawn).toBeGreaterThanOrEqual(held + played);
    expect(stats.reduce((t, st) => t + GOODS.reduce((u, g) => u + (st.goodsProduced ?? emptyGoods())[g], 0), 0)).toBeGreaterThan(0);
    const r = s.stats.raids ?? { held: 0, fell: 0 };
    expect(r.held + r.fell).toBeLessThanOrEqual(f.raids);
    expect(stats.reduce((t, st) => t + (st.townsLost ?? 0), 0)).toBe(seen.townsLost);
  });
});

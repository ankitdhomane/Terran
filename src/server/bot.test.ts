import { describe, expect, it, vi } from 'vitest';
import { actingPlayers, applyAction, autoAct, createGame } from '../shared/engine';
import { DEFAULT_SETTINGS } from '../shared/types';
import { botAction } from './bot';
import { RoomManager } from './rooms';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `b${i}`, name: `Bot ${i}`, connected: true }));

describe('bots', () => {
  for (const [players, seed] of [
    [3, 1],
    [4, 2],
    [6, 3],
    [8, 4],
  ] as const) {
    it(`finish a ${players}-player game on their own`, () => {
      let s = createGame(people(players), { ...DEFAULT_SETTINGS, maxPlayers: players, extraBuildPhase: true }, seed);
      let fallbacks = 0;
      for (let step = 0; step < 30000 && s.phase !== 'ended'; step++) {
        const actor = [...actingPlayers(s), ...s.players.map((p) => p.id)].find((id) => botAction(s, id));
        const action = actor ? botAction(s, actor) : null;
        if (actor && action) s = applyAction(s, actor, action);
        else (s = autoAct(s)), fallbacks++;
      }
      expect(s.phase).toBe('ended');
      expect(fallbacks).toBeLessThan(5);
    });
  }

  for (const [players, seed] of [
    [3, 5],
    [4, 6],
    [6, 7],
  ] as const) {
    it(`finish a ${players}-player Frontier game on their own`, () => {
      let s = createGame(people(players), { ...DEFAULT_SETTINGS, mode: 'frontier', pointsToWin: 13, maxPlayers: players }, seed);
      let fallbacks = 0;
      for (let step = 0; step < 40000 && s.phase !== 'ended'; step++) {
        const actor = [...actingPlayers(s), ...s.players.map((p) => p.id)].find((id) => botAction(s, id));
        const action = actor ? botAction(s, actor) : null;
        if (actor && action) s = applyAction(s, actor, action);
        else (s = autoAct(s)), fallbacks++;
      }
      expect(s.phase).toBe('ended');
      expect(s.frontier!.raids).toBeGreaterThan(0);
      expect(fallbacks).toBeLessThan(5);
    });
  }

  it('can be added and removed by the host, and play when the game starts', () => {
    vi.useFakeTimers();
    const rooms = new RoomManager({ onRoom() {}, onGame() {} });
    const room = rooms.create('host', 'Ankit');
    expect(() => rooms.addBot(room, 'someone-else')).toThrow();
    rooms.addBot(room, 'host');
    rooms.addBot(room, 'host');
    expect(room.members.filter((m) => m.bot)).toHaveLength(2);
    rooms.removeBot(room, 'host', room.members[2].id);
    expect(room.members).toHaveLength(2);
    rooms.start(room, 'host');
    // Let the bots play: the game should move on without the human only when the human is not needed.
    vi.advanceTimersByTime(60_000);
    expect(room.game!.log.length).toBeGreaterThan(1);
    rooms.remove(room);
    vi.useRealTimers();
  });

  it('rematches with the same board, or a new one', () => {
    vi.useFakeTimers();
    const rooms = new RoomManager({ onRoom() {}, onGame() {} });
    const room = rooms.create('host', 'Ankit');
    rooms.addBot(room, 'host');
    rooms.addBot(room, 'host');
    rooms.start(room, 'host');
    expect(() => rooms.rematch(room, 'host', true)).toThrow();
    room.game!.phase = 'ended';
    const board = structuredClone(room.game!.board);
    // A Surveyor swap during the game doesn't carry over: the same map is the map as it was dealt.
    const tiles = room.game!.board.tiles;
    const [a, b] = [tiles.find((t) => t.number === 3)!, tiles.find((t) => t.number === 4)!];
    [a.number, b.number] = [b.number, a.number];
    rooms.rematch(room, 'host', true);
    expect(room.game!.phase).toBe('setup');
    expect(room.game!.board).toEqual(board);
    room.game!.phase = 'ended';
    expect(() => rooms.rematch(room, room.members[1].id, false)).toThrow();
    rooms.rematch(room, 'host', false);
    expect(room.game!.players).toHaveLength(3);
    rooms.remove(room);
    vi.useRealTimers();
  });
});

describe('fog rematch', () => {
  it('deals the fogged tiles again on a same-map rematch, keeping the visible ones', () => {
    vi.useFakeTimers();
    const rooms = new RoomManager({ onRoom() {}, onGame() {} });
    const room = rooms.create('host', 'Ankit');
    rooms.updateSettings(room, 'host', { ...room.settings, maxPlayers: 5, mapId: 'mistwood' });
    for (let i = 0; i < 4; i++) rooms.addBot(room, 'host');
    rooms.start(room, 'host');
    const before = structuredClone(room.game!.board);
    const fog = [...room.game!.fog!];
    let moved = false;
    for (let i = 0; i < 5 && !moved; i++) {
      room.game!.phase = 'ended';
      rooms.rematch(room, 'host', true);
      const after = room.game!.board;
      for (const t of after.tiles) if (!fog.includes(t.id)) expect(t).toEqual(before.tiles[t.id]);
      moved = fog.some((t) => after.tiles[t].terrain !== before.tiles[t].terrain || after.tiles[t].number !== before.tiles[t].number);
      const gold = after.tiles.find((t) => t.terrain === 'gold')!;
      expect(gold.number).toBe(6);
    }
    expect(moved).toBe(true);
    rooms.remove(room);
    vi.useRealTimers();
  });
});

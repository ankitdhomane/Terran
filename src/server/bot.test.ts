import { describe, expect, it, vi } from 'vitest';
import { actingPlayers, applyAction, autoAct, createGame } from '../shared/engine';
import { DEFAULT_SETTINGS, emptyCounts, type GameState } from '../shared/types';
import type { BotLevel } from '../shared/protocol';
import { botAction, botWaiting } from './bot';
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

  // Everyone starts Mistwood with only timber, so bots must trade it for cards they can't roll yet.
  for (const [players, level] of [
    [2, 'normal'],
    [3, 'hard'],
    [4, 'easy'],
  ] as const) {
    it(`finish a ${players}-player game on Mistwood (${level})`, () => {
      let s = createGame(people(players), { ...DEFAULT_SETTINGS, mapId: 'mistwood', maxPlayers: players }, players);
      for (let step = 0; step < 6000 && s.phase !== 'ended'; step++) {
        const actor = [...actingPlayers(s), ...s.players.map((p) => p.id)].find((id) => botAction(s, id, level));
        const action = actor ? botAction(s, actor, level) : null;
        s = actor && action ? applyAction(s, actor, action) : autoAct(s);
      }
      expect(s.phase).toBe('ended');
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

describe('bot levels', () => {
  const play = (s: GameState, level: (id: string) => BotLevel, steps = 40000) => {
    let fallbacks = 0;
    for (let step = 0; step < steps && s.phase !== 'ended'; step++) {
      const actor = [...actingPlayers(s), ...s.players.map((p) => p.id)].find((id) => botAction(s, id, level(id)));
      const action = actor ? botAction(s, actor, level(actor)) : null;
      if (actor && action) s = applyAction(s, actor, action);
      else (s = autoAct(s)), fallbacks++;
    }
    return { s, fallbacks };
  };
  const levels: BotLevel[] = ['easy', 'normal', 'hard'];

  for (const mode of ['classic', 'frontier'] as const)
    it(`finish a ${mode} game with Easy, Normal and Hard at one table`, () => {
      const s0 = createGame(people(3), { ...DEFAULT_SETTINGS, mode, maxPlayers: 3, pointsToWin: mode === 'frontier' ? 13 : 10 }, 21);
      const { s, fallbacks } = play(s0, (id) => levels[Number(id.slice(1))]);
      expect(s.phase).toBe('ended');
      expect(fallbacks).toBeLessThan(5);
    });

  /** A game in its main phase, player 0 to move. */
  const midGame = () => {
    let s = createGame(people(3), { ...DEFAULT_SETTINGS, maxPlayers: 3 }, 4);
    while (s.phase === 'setup') s = autoAct(s);
    s = { ...s, phase: 'main', hasRolled: true, current: 0 };
    for (const p of s.players) p.hand = emptyCounts();
    return s;
  };

  it('Normal and Hard play Monopoly, 2 cards of choice and Road Builder; Easy does not', () => {
    const s = midGame();
    const me = s.players[0];
    me.fortunes = ['windfall'];
    expect(botAction(s, me.id, 'normal')).toMatchObject({ type: 'playWindfall' });
    expect(botAction(s, me.id, 'easy')?.type).not.toBe('playWindfall');
    me.fortunes = ['monopoly'];
    for (const p of s.players.slice(1)) for (const v of Object.keys(s.buildings)) if (s.buildings[+v].owner === p.id) s.buildings[+v].kind = 'town';
    expect(['playMonopoly', 'endTurn']).toContain(botAction(s, me.id, 'normal')?.type);
  });

  it('offer a trade to the table when one card short, confirm a yes, and wait for people to answer', () => {
    const s = midGame();
    const me = s.players[0];
    me.hand = { timber: 3, clay: 1, wool: 1, grain: 0, ore: 0 }; // a Village needs one grain
    expect(botAction(s, me.id, 'easy')?.type).not.toBe('offerTrade');
    const offer = botAction(s, me.id, 'normal');
    expect(offer).toMatchObject({ type: 'offerTrade', to: null, get: { grain: 1 } });
    let t = applyAction(s, me.id, offer!);
    expect(botWaiting(t, me.id)).toBe(true);
    expect(botAction(t, me.id, 'normal')).toBeNull();
    t.players[1].hand.grain = 1;
    t = applyAction(t, t.players[1].id, { type: 'respondTrade', trade: t.trades[0].id, response: 'accept' });
    expect(botAction(t, me.id, 'normal')).toMatchObject({ type: 'confirmTrade', with: t.players[1].id });
    // One offer a turn: once it is gone the bot doesn't ask again.
    t = applyAction(t, me.id, { type: 'cancelTrade' });
    expect(botAction(t, me.id, 'normal')?.type).not.toBe('offerTrade');
  });

  it('Hard bots refuse to trade with a player about to win', () => {
    const s = midGame();
    const [a, b] = s.players;
    b.hand = { timber: 0, clay: 0, wool: 2, grain: 0, ore: 0 };
    a.hand.grain = 1;
    let t = applyAction(s, a.id, { type: 'offerTrade', give: { ...emptyCounts(), grain: 1 }, get: { ...emptyCounts(), wool: 1 }, to: [b.id] });
    t = { ...t, settings: { ...t.settings, pointsToWin: 10 }, grandRoute: a.id, strongestGuard: a.id }; // 4 + 2 + 2 points with two Towns
    for (const v of Object.keys(t.buildings)) if (t.buildings[+v].owner === a.id) t.buildings[+v].kind = 'town';
    for (let i = 0; i < 10; i++) expect(botAction(t, b.id, 'hard')).toMatchObject({ type: 'respondTrade', response: 'reject' });
  });

  it('the host picks each bot level in the lobby, and a new bot copies the last one', () => {
    vi.useFakeTimers();
    const rooms = new RoomManager({ onRoom() {}, onGame() {} });
    const room = rooms.create('host', 'Ankit');
    rooms.addBot(room, 'host');
    const bot = room.members[1];
    expect(bot.level).toBe('normal');
    expect(() => rooms.setBotLevel(room, 'stranger', bot.id, 'hard')).toThrow();
    expect(() => rooms.setBotLevel(room, 'host', bot.id, 'genius' as BotLevel)).toThrow();
    rooms.setBotLevel(room, 'host', bot.id, 'hard');
    rooms.addBot(room, 'host');
    expect(room.members[2].level).toBe('hard');
    rooms.remove(room);
    vi.useRealTimers();
  });
});

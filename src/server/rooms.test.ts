import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTO_ROLL_MS, ROLL_HOLD_MS, LAST_MOVE_GRACE_MS, LOBBY_GRACE_MS, RAIDER_MS, RoomManager, clampSettings } from './rooms';
import { TRADE_ANSWER_MS, applyAction, autoAct, bankRate, legalRoadSpots } from '../shared/engine';
import { countTotal, emptyCounts } from '../shared/types';
import { WISH_MS } from '../shared/protocol';

const manager = () => new RoomManager({ onRoom: () => {}, onGame: () => {} });

describe('lobby seats across reloads', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps the room when its only player reloads the page', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Ankit');
    rooms.disconnect(room, 'p1'); // the old tab's socket closes
    expect(rooms.get(room.code)).toBe(room);
    expect(room.members[0].connected).toBe(false);

    vi.advanceTimersByTime(LOBBY_GRACE_MS - 1000);
    rooms.join(room, 'p1', 'Ankit'); // the reloaded tab rejoins
    vi.advanceTimersByTime(LOBBY_GRACE_MS * 2);
    expect(rooms.get(room.code)).toBe(room);
    expect(room.members).toMatchObject([{ id: 'p1', connected: true }]);
    expect(room.hostId).toBe('p1');
  });

  it('closes the room once the grace period passes with nobody back', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Ankit');
    rooms.addBot(room, 'p1');
    rooms.disconnect(room, 'p1');
    vi.advanceTimersByTime(LOBBY_GRACE_MS + 1);
    expect(rooms.get(room.code)).toBeUndefined();
  });

  it('hands the host role to a connected player when the host does not come back', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.disconnect(room, 'p1');
    expect(room.hostId).toBe('p1'); // still theirs during the grace period
    vi.advanceTimersByTime(LOBBY_GRACE_MS + 1);
    expect(room.members.map((m) => m.id)).toEqual(['p2']);
    expect(room.hostId).toBe('p2');
  });

  it('frees the seat straight away when the player presses Leave', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.leave(room, 'p2');
    expect(room.members.map((m) => m.id)).toEqual(['p1']);
    rooms.leave(room, 'p1');
    expect(rooms.get(room.code)).toBeUndefined();
  });

  it('keeps a seat in a running game when the player leaves', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.start(room, 'p1');
    rooms.leave(room, 'p2');
    vi.advanceTimersByTime(LOBBY_GRACE_MS + 1);
    expect(room.members).toMatchObject([{ id: 'p1' }, { id: 'p2', connected: false }]);
    rooms.remove(room);
  });
});

describe('auto roll', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('rolls the dice for a player who has not rolled within 8 seconds', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.updateSettings(room, 'p1', { ...room.settings, turnTimerSeconds: 0 });
    rooms.start(room, 'p1');
    // Finish setup quickly by letting the server place pieces.
    for (let i = 0; i < 20 && room.game!.phase === 'setup'; i++) {
      room.game!.phaseStartedAt = Date.now();
      (rooms as any).timeout(room);
    }
    expect(room.game!.phase).toBe('roll');
    expect(room.deadline).toBe(room.game!.phaseStartedAt + AUTO_ROLL_MS);
    vi.advanceTimersByTime(AUTO_ROLL_MS - 100);
    expect(room.game!.phase).toBe('roll');
    vi.advanceTimersByTime(200);
    expect(room.game!.phase).not.toBe('roll');
    expect(room.game!.dice).not.toBeNull();
    rooms.remove(room);
  });
});

describe('rooms nobody is watching', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('pauses bots and timers when every human has left, and resumes when one returns', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.addBot(room, 'p1');
    rooms.addBot(room, 'p1');
    rooms.start(room, 'p1');
    rooms.disconnect(room, 'p1');
    const frozen = room.game;
    vi.advanceTimersByTime(10 * 60_000);
    expect(room.game).toBe(frozen); // nothing moved
    expect(room.timer).toBeNull();
    expect(room.botTimer).toBeNull();
    rooms.join(room, 'p1', 'Host');
    vi.advanceTimersByTime(120_000);
    expect(room.game).not.toBe(frozen);
    rooms.remove(room);
  });

  it('lets another player start the next game if the host left', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.join(room, 'p3', 'Third');
    rooms.start(room, 'p1');
    room.game!.phase = 'ended';
    room.game!.winner = 'p2';
    expect(() => rooms.rematch(room, 'p2', false)).toThrow(/host/); // host is still here
    rooms.disconnect(room, 'p1');
    rooms.rematch(room, 'p2', false);
    expect(room.hostId).toBe('p2');
    expect(room.game!.phase).toBe('setup');
    expect(room.members.map((m) => m.id).sort()).toEqual(['p2', 'p3']);
    rooms.remove(room);
  });
});

describe('replays', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('records a frame for every move and hands the replay out once the game ends', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.addBot(room, 'p1');
    rooms.addBot(room, 'p1');
    rooms.updateSettings(room, 'p1', { ...room.settings, turnTimerSeconds: 30 });
    room.settings.pointsToWin = 4; // below the lobby minimum, just to keep the test short
    rooms.start(room, 'p1');
    expect(room.frames.length).toBe(1);
    expect(() => rooms.replay(room)).toThrow(/ends/);
    for (let i = 0; i < 20000 && room.game!.phase !== 'ended'; i++) vi.advanceTimersByTime(1000);
    expect(room.game!.phase).toBe('ended');
    const frames = rooms.replay(room).slice();
    expect(frames.length).toBeGreaterThan(10);
    // Frames follow the game: roads only ever get added, turns never go back.
    for (let i = 1; i < frames.length; i++) {
      expect(Object.keys(frames[i].roads).length).toBeGreaterThanOrEqual(Object.keys(frames[i - 1].roads).length);
      expect(frames[i].turn).toBeGreaterThanOrEqual(frames[i - 1].turn);
    }
    const last = frames[frames.length - 1];
    expect(last.points[room.game!.winner!]).toBeGreaterThanOrEqual(4);
    expect(last.text.join(' ')).toMatch(/wins/);
    // The log lines across all frames are each move's own lines, not repeats of the whole log.
    expect(frames.flatMap((f) => f.text).filter((t) => t.startsWith('New game')).length).toBe(1);

    // A rematch starts a fresh replay.
    rooms.rematch(room, 'p1', false);
    expect(room.frames.length).toBe(1);
    rooms.remove(room);
    void applyAction;
  });
});

describe('raider and trade timers', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const mainPhase = () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.join(room, 'p3', 'Third');
    rooms.updateSettings(room, 'p1', { ...room.settings, turnTimerSeconds: 0 });
    rooms.start(room, 'p1');
    for (let i = 0; i < 40 && room.game!.phase !== 'main'; i++) {
      room.game!.phaseStartedAt = Date.now();
      (rooms as any).timeout(room);
    }
    return { rooms, room };
  };

  it('moves the Raider for a player who takes more than 10 seconds, even with the turn timer off', () => {
    const { rooms, room } = mainPhase();
    expect(room.game!.phase).toBe('main');
    const cur = room.game!.players[room.game!.current];
    cur.fortunes = ['guard'];
    rooms.act(room, cur.id, { type: 'playGuard' });
    expect(room.game!.phase).toBe('moveRaider');
    expect(room.deadline).toBe(room.game!.phaseStartedAt + RAIDER_MS);
    const before = room.game!.raiderTile;
    vi.advanceTimersByTime(RAIDER_MS + 50);
    expect(room.game!.raiderTile).not.toBe(before);
    rooms.remove(room);
  });

  it('declines for players who do not answer a trade in time and closes the offer', () => {
    const { rooms, room } = mainPhase();
    const g = room.game!;
    const cur = g.players[g.current];
    cur.hand = { ...emptyCounts(), timber: 1 };
    for (const p of g.players) if (p !== cur) p.hand = { ...emptyCounts(), ore: 1 };
    rooms.act(room, cur.id, { type: 'offerTrade', give: { ...emptyCounts(), timber: 1 }, get: { ...emptyCounts(), ore: 1 }, to: null });
    expect(room.game!.trades).toHaveLength(1);
    vi.advanceTimersByTime(TRADE_ANSWER_MS - 100);
    expect(room.game!.trades).toHaveLength(1);
    vi.advanceTimersByTime(200);
    expect(room.game!.trades).toEqual([]);
    rooms.remove(room);
  });
});

describe('last-second moves', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('gives 10 more seconds when someone acts with less than that left on the turn timer', () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.updateSettings(room, 'p1', { ...room.settings, turnTimerSeconds: 60 });
    rooms.start(room, 'p1');
    for (let i = 0; i < 40 && room.game!.phase !== 'main'; i++) {
      room.game!.phaseStartedAt = Date.now();
      (rooms as any).timeout(room);
    }
    expect(room.game!.phase).toBe('main');
    const started = room.game!.phaseStartedAt;
    expect(room.deadline).toBe(started + 60_000);
    const cur = room.game!.players[room.game!.current];
    cur.hand = { timber: 0, clay: 0, wool: 8, grain: 0, ore: 0 };
    // Early moves leave the timer alone.
    rooms.act(room, cur.id, { type: 'bankTrade', give: 'wool', get: 'ore' });
    expect(room.deadline).toBe(started + 60_000);
    // With 3 seconds left, a move tops it up to 10.
    vi.advanceTimersByTime(57_000);
    rooms.act(room, cur.id, { type: 'bankTrade', give: 'wool', get: 'grain' });
    expect(room.deadline).toBe(Date.now() + LAST_MOVE_GRACE_MS);
    vi.advanceTimersByTime(9_000);
    expect(room.game!.phaseStartedAt).toBe(started);
    vi.advanceTimersByTime(1_100);
    expect(room.game!.phaseStartedAt).not.toBe(started);
    rooms.remove(room);
  });
});

describe('points to win', () => {
  it('never goes below 10 or above 20', () => {
    expect(clampSettings({ pointsToWin: 3 }).pointsToWin).toBe(10);
    expect(clampSettings({ mode: 'frontier', pointsToWin: 6 }).pointsToWin).toBe(10);
    expect(clampSettings({ pointsToWin: 25 }).pointsToWin).toBe(20);
    expect(clampSettings({ pointsToWin: 14 }).pointsToWin).toBe(14);
  });
});


describe('holding the dice, pausing and reactions', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const atRoll = (rooms: RoomManager) => {
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.updateSettings(room, 'p1', { ...room.settings, turnTimerSeconds: 0 });
    rooms.start(room, 'p1');
    for (let i = 0; i < 20 && room.game!.phase === 'setup'; i++) {
      room.game!.phaseStartedAt = Date.now();
      (rooms as any).timeout(room);
    }
    expect(room.game!.phase).toBe('roll');
    return room;
  };

  it('holds the dice while the player looks at a card before rolling', () => {
    const rooms = manager();
    const room = atRoll(rooms);
    const me = room.game!.players[room.game!.current].id;
    rooms.holdRoll(room, room.game!.players.find((p) => p.id !== me)!.id, true); // not their turn: ignored
    rooms.holdRoll(room, me, true);
    vi.advanceTimersByTime(AUTO_ROLL_MS + 1000);
    expect(room.game!.phase).toBe('roll');
    rooms.holdRoll(room, me, false); // closed the card: roll soon
    vi.advanceTimersByTime(3_100);
    expect(room.game!.phase).not.toBe('roll');
    expect(ROLL_HOLD_MS).toBeGreaterThan(AUTO_ROLL_MS);
    rooms.remove(room);
  });

  it('pauses everything for the host and picks the timer up where it was', () => {
    const rooms = manager();
    const room = atRoll(rooms);
    expect(() => rooms.pause(room, 'p2', true)).toThrow(/host/);
    vi.advanceTimersByTime(3_000);
    rooms.pause(room, 'p1', true);
    expect(rooms.update(room, 'p1')!.paused).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(room.game!.phase).toBe('roll');
    const me = room.game!.players[room.game!.current].id;
    expect(() => rooms.act(room, me, { type: 'rollDice' })).toThrow(/paused/);
    rooms.pause(room, 'p1', false);
    vi.advanceTimersByTime(AUTO_ROLL_MS - 3_000 - 200);
    expect(room.game!.phase).toBe('roll');
    vi.advanceTimersByTime(400);
    expect(room.game!.phase).not.toBe('roll');
    rooms.remove(room);
  });

  it('lets a guest resume if the host has gone', () => {
    const rooms = manager();
    const room = atRoll(rooms);
    rooms.pause(room, 'p1', true);
    rooms.disconnect(room, 'p1');
    rooms.pause(room, 'p2', false);
    expect(room.pausedAt).toBeNull();
    rooms.remove(room);
  });

  it('passes on quick reactions, a few at a time', () => {
    const seen: string[] = [];
    const rooms = new RoomManager({ onRoom: () => {}, onGame: () => {}, onReaction: (_r, x) => seen.push(`${x.player}:${x.key}`) });
    const room = rooms.create('p1', 'Host');
    rooms.react(room, 'p1', 'gg');
    rooms.react(room, 'p1', 'nice'); // too soon
    rooms.react(room, 'p1', 'nope' as any);
    rooms.react(room, 'stranger', 'gg');
    vi.advanceTimersByTime(2_000);
    rooms.react(room, 'p1', 'wow');
    expect(seen).toEqual(['p1:gg', 'p1:wow']);
    rooms.remove(room);
  });
});

describe('room scoreboard and trade wishes', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const started = (rooms: RoomManager) => {
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.updateSettings(room, 'p1', { ...room.settings, turnTimerSeconds: 0 });
    rooms.start(room, 'p1');
    return room;
  };
  /** Ends the current game with this winner, as the last move of a game would. */
  const win = (rooms: RoomManager, room: ReturnType<RoomManager['create']>, winner: string) => {
    room.game = { ...room.game!, phase: 'ended', winner };
    (rooms as any).changed(room);
    (rooms as any).changed(room); // later updates of the same finished game don't count again
  };

  it('counts wins game after game, once per game', () => {
    const rooms = manager();
    const room = started(rooms);
    expect(rooms.info(room).series).toBeUndefined();
    win(rooms, room, 'p2');
    expect(rooms.info(room).series).toEqual({ games: 1, wins: { p1: 0, p2: 1 }, names: { p1: 'Host', p2: 'Guest' } });
    vi.advanceTimersByTime(5);
    rooms.rematch(room, 'p1', false);
    win(rooms, room, 'p2');
    expect(rooms.info(room).series!.games).toBe(2);
    expect(rooms.info(room).series!.wins.p2).toBe(2);
    rooms.remove(room);
  });

  it('shows a trade wish to everyone until it runs out or is cleared', () => {
    const rooms = manager();
    const room = started(rooms);
    rooms.wish(room, 'p1', 'ore');
    rooms.wish(room, 'p2', 'coin'); // goods only in Frontier
    rooms.wish(room, 'stranger', 'ore');
    expect(rooms.update(room, 'p2')!.wishes).toEqual([{ player: 'p1', card: 'ore', until: expect.any(Number) }]);
    vi.advanceTimersByTime(WISH_MS + 1);
    expect(rooms.update(room, 'p2')!.wishes).toBeUndefined();
    rooms.wish(room, 'p1', 'grain');
    rooms.wish(room, 'p1', null);
    expect(rooms.update(room, 'p1')!.wishes).toBeUndefined();
    rooms.remove(room);
  });
});

describe('guided first game', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lets you go first, pays your first roll, sets up a bank trade and a road, then rolls a 7', () => {
    const rooms = manager();
    const room = rooms.create('me', 'Ankit');
    rooms.startTutorial(room, 'me');
    expect(rooms.info(room).tutorial).toBe(true);
    expect(room.members.filter((m) => m.bot && m.level === 'easy')).toHaveLength(2);
    const g = () => room.game!;
    expect(g().players[0].id).toBe('me');
    expect(room.settings.turnTimerSeconds).toBe(0);
    // Everyone's opening pieces (auto-placed here), then it's your roll.
    const step = () => {
      room.game = autoAct(g());
      (rooms as any).changed(room);
    };
    while (g().phase === 'setup') step();
    expect(g().players[g().current].id).toBe('me');
    const before = countTotal(g().players[0].hand);
    rooms.act(room, 'me', { type: 'rollDice' });
    expect(g().dice![0] + g().dice![1]).not.toBe(7);
    expect(countTotal(g().players[0].hand)).toBeGreaterThan(before);
    // Four of one card for a bank trade.
    const hand = g().players[0].hand;
    const most = (Object.keys(hand) as (keyof typeof hand)[]).reduce((a, b) => (hand[b] > hand[a] ? b : a));
    expect(hand[most]).toBeGreaterThanOrEqual(bankRate(g(), 'me', most));
    rooms.act(room, 'me', { type: 'bankTrade', give: most, get: most === 'timber' ? 'clay' : 'timber' });
    // Then what a road needs.
    expect(g().players[0].hand.timber).toBeGreaterThan(0);
    expect(g().players[0].hand.clay).toBeGreaterThan(0);
    const edge = legalRoadSpots(g(), 'me')[0];
    rooms.act(room, 'me', { type: 'buildRoad', edge });
    rooms.act(room, 'me', { type: 'endTurn' });
    while (g().players[g().current].id !== 'me' || g().phase !== 'roll') step();
    rooms.act(room, 'me', { type: 'rollDice' });
    expect(g().dice![0] + g().dice![1]).toBe(7);
    // A rematch is a normal game.
    room.game = { ...g(), phase: 'ended', winner: 'me' };
    rooms.rematch(room, 'me', false);
    expect(rooms.info(room).tutorial).toBeUndefined();
    rooms.remove(room);
  });
});

describe('running out of time while picking a Capital', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** The current player is in their main phase with 2 Towns, one level away from the Order Capital. */
  const picking = () => {
    const rooms = manager();
    const room = rooms.create('p1', 'Host');
    rooms.join(room, 'p2', 'Guest');
    rooms.updateSettings(room, 'p1', { ...room.settings, mode: 'frontier', turnTimerSeconds: 60 });
    rooms.start(room, 'p1');
    for (let i = 0; i < 20 && room.game!.phase === 'setup'; i++) (rooms as any).timeout(room);
    const g = room.game!;
    g.phase = 'main';
    g.hasRolled = true;
    g.phaseStartedAt = Date.now();
    const me = g.players[g.current];
    for (const b of Object.values(g.buildings)) if (b.owner === me.id) b.kind = 'town';
    me.frontier!.guilds.order = 3;
    me.frontier!.goods.coin = 4;
    (rooms as any).schedule(room);
    const towns = Object.keys(g.buildings).map(Number).filter((v) => g.buildings[v].owner === me.id);
    return { rooms, room, me: me.id, towns };
  };
  const order = (room: ReturnType<typeof picking>['room']) => room.game!.frontier!.capitals.order;

  it('buys the level and uses a random Town, then ends the turn', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 40 && seen.size < 2; i++) {
      const { rooms, room, me, towns } = picking();
      const turn = room.game!.turnNumber;
      rooms.pickingCapital(room, me, 'order');
      vi.advanceTimersByTime(59_000);
      expect(order(room)).toBeNull();
      vi.advanceTimersByTime(1_100);
      expect(order(room)?.owner).toBe(me);
      expect(towns).toContain(order(room)!.vertex);
      expect(room.game!.players.find((p) => p.id === me)!.frontier!.goods.coin).toBe(0);
      expect(room.game!.turnNumber).toBe(turn + 1);
      seen.add(order(room)!.vertex);
      rooms.remove(room);
    }
    expect(seen.size).toBe(2);
  });

  it('buys nothing after a cancel, for another player, or when the level earns no Capital', () => {
    for (const set of [
      (r: ReturnType<typeof picking>) => (r.rooms.pickingCapital(r.room, r.me, 'order'), r.rooms.pickingCapital(r.room, r.me, null)),
      (r: ReturnType<typeof picking>) => r.rooms.pickingCapital(r.room, r.me === 'p1' ? 'p2' : 'p1', 'order'),
      (r: ReturnType<typeof picking>) => r.rooms.pickingCapital(r.room, r.me, 'learning'),
      (r: ReturnType<typeof picking>) => r.rooms.pickingCapital(r.room, r.me, 'nonsense' as never),
    ]) {
      const r = picking();
      const turn = r.room.game!.turnNumber;
      set(r);
      vi.advanceTimersByTime(60_100);
      expect(order(r.room)).toBeNull();
      expect(r.room.game!.players.find((p) => p.id === r.me)!.frontier!.goods.coin).toBe(4);
      expect(r.room.game!.turnNumber).toBe(turn + 1);
      r.rooms.remove(r.room);
    }
  });
});

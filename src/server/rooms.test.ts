import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTO_ROLL_MS, LAST_MOVE_GRACE_MS, LOBBY_GRACE_MS, RAIDER_MS, RoomManager, clampSettings } from './rooms';
import { TRADE_ANSWER_MS, applyAction } from '../shared/engine';
import { emptyCounts } from '../shared/types';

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

  it('rolls the dice for a player who has not rolled within 5 seconds', () => {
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

describe('maps by player count', () => {
  it('drops a map that does not fit the room size back to the best fit', () => {
    expect(clampSettings({ mapId: 'smallIsle', maxPlayers: 8 }).mapId).toBe('auto');
    expect(clampSettings({ mapId: 'smallIsle', maxPlayers: 4 }).mapId).toBe('smallIsle');
    expect(clampSettings({ mapId: 'greatArchipelago', maxPlayers: 6 }).mapId).toBe('auto');
  });
});

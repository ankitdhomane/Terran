import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTO_ROLL_MS, LOBBY_GRACE_MS, RoomManager } from './rooms';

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

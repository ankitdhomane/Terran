// Socket.io wiring: turns client messages into RoomManager calls and pushes updates back.
// Everything a client sends is untrusted, so every handler validates its input and never throws.

import { createHash } from 'node:crypto';
import type { Server } from 'socket.io';
import { GameError } from '../shared/errors';
import type { Card } from '../shared/types';
import type { BotLevel, ClientToServer, ReactionKey, ServerToClient } from '../shared/protocol';
import { RoomManager, type Room } from './rooms';

type AckFn = (r: { ok: false; error: string } | ({ ok: true } & object)) => void;

/**
 * Runs a client request and reports the result through its ack callback, if it sent one.
 * Never throws: an exception inside a socket.io handler would take down the whole server.
 */
function attempt(fn: () => object | void, ack: unknown) {
  const reply: AckFn = typeof ack === 'function' ? (ack as AckFn) : () => {};
  try {
    reply({ ok: true, ...(fn() ?? {}) });
  } catch (e) {
    const error = e instanceof GameError ? e.message : 'Something went wrong';
    if (!(e instanceof GameError)) console.error(e);
    try {
      reply({ ok: false, error });
    } catch (err) {
      console.error('ack failed', err);
    }
  }
}

/** Reads a non-empty string field from an untrusted payload. */
function field(payload: unknown, key: string, what: string): string {
  const v = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>)[key] : undefined;
  if (typeof v !== 'string' || !v.trim()) throw new GameError(`Missing ${what}`);
  return v;
}

/**
 * Each browser keeps a secret player key. Everyone else only ever sees this hash of it (in the seat list and
 * the game), so knowing another player's id is never enough to sit in their seat and read their cards.
 */
export function publicId(secret: string): string {
  return 'u' + createHash('sha256').update(secret).digest('base64url').slice(0, 16);
}

/** The caller's secret player key, turned into the public id the rooms and the game use. */
function playerOf(payload: unknown): string {
  const secret = field(payload, 'playerId', 'player id');
  if (secret.length > 200) throw new GameError('Bad player id');
  return publicId(secret);
}

/** Like field(), but an absent or odd value just becomes an empty string. */
function optionalField(payload: unknown, key: string): string {
  const v = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>)[key] : undefined;
  return typeof v === 'string' ? v : '';
}

export function attachGameServer(io: Server<ClientToServer, ServerToClient>): RoomManager {
  // socket id -> where it sits
  const seats = new Map<string, { room: string; playerId: string }>();

  const rooms = new RoomManager({
    onRoom(room) {
      // Sent seat by seat, so each player is told which seat is theirs.
      for (const [sid, seat] of seats) {
        if (seat.room !== room.code) continue;
        io.to(sid).emit('room', { ...rooms.info(room), you: seat.playerId });
      }
    },
    onGame(room) {
      for (const [sid, seat] of seats) {
        if (seat.room !== room.code) continue;
        io.to(sid).emit('game', rooms.update(room, seat.playerId));
      }
    },
    onReaction(room, reaction) {
      io.to(room.code).emit('reaction', reaction);
    },
  });

  io.on('connection', (socket) => {
    const seatedRoom = (): [Room, string] => {
      const seat = seats.get(socket.id);
      const room = seat && rooms.get(seat.room);
      if (!seat || !room) throw new GameError('You are not in a room');
      return [room, seat.playerId];
    };

    const sit = (room: Room, playerId: string) => {
      const old = seats.get(socket.id);
      if (old && old.room !== room.code) leave(true);
      seats.set(socket.id, { room: room.code, playerId });
      socket.join(room.code);
      socket.emit('room', { ...rooms.info(room), you: playerId });
      socket.emit('game', rooms.update(room, playerId));
    };

    /** Unseats this socket. `chosen` is true when the player pressed Leave, false when the connection dropped. */
    const leave = (chosen = false) => {
      const seat = seats.get(socket.id);
      if (!seat) return;
      seats.delete(socket.id);
      socket.leave(seat.room);
      const room = rooms.get(seat.room);
      // Only mark the player gone if they have no other open tab in the room.
      const stillHere = [...seats.values()].some((s) => s.room === seat.room && s.playerId === seat.playerId);
      if (room && !stillHere) {
        if (chosen) rooms.leave(room, seat.playerId);
        else rooms.disconnect(room, seat.playerId);
      }
    };

    socket.on('createRoom', (payload, ack) =>
      attempt(() => {
        const playerId = playerOf(payload);
        leave(true);
        const room = rooms.create(playerId, optionalField(payload, 'name'));
        sit(room, playerId);
        return { code: room.code };
      }, ack),
    );

    socket.on('joinRoom', (payload, ack) =>
      attempt(() => {
        const room = rooms.get(optionalField(payload, 'code'));
        if (!room) throw new GameError('No room with that code');
        const playerId = playerOf(payload);
        rooms.join(room, playerId, optionalField(payload, 'name'));
        sit(room, playerId);
      }, ack),
    );

    socket.on('leaveRoom', () =>
      attempt(() => {
        leave(true);
        socket.emit('room', null);
        socket.emit('game', null);
      }, undefined),
    );

    socket.on('listRooms', (ack) => {
      if (typeof ack !== 'function') return;
      try {
        ack(rooms.publicRooms());
      } catch (e) {
        console.error('listRooms failed', e);
      }
    });

    socket.on('updateSettings', (settings, ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.updateSettings(room, id, settings);
      }, ack),
    );

    socket.on('startGame', (ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.start(room, id);
      }, ack),
    );

    socket.on('startTutorial', (ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.startTutorial(room, id);
      }, ack),
    );

    socket.on('addBot', (ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.addBot(room, id);
      }, ack),
    );

    socket.on('setBotLevel', (botId, level, ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.setBotLevel(room, id, String(botId), String(level) as BotLevel);
      }, ack),
    );

    socket.on('removeBot', (botId, ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.removeBot(room, id, String(botId));
      }, ack),
    );

    socket.on('rematch', (sameMap, ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.rematch(room, id, !!sameMap);
      }, ack),
    );

    socket.on('newGame', (ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.newGame(room, id);
      }, ack),
    );

    socket.on('getReplay', (ack) =>
      attempt(() => {
        const [room] = seatedRoom();
        return { frames: rooms.replay(room) };
      }, ack),
    );

    socket.on('action', (action, ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.act(room, id, action);
      }, ack),
    );

    socket.on('holdRoll', (on) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.holdRoll(room, id, !!on);
      }, undefined),
    );

    socket.on('pickingCapital', (guild) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.pickingCapital(room, id, guild);
      }, undefined),
    );

    socket.on('pause', (paused, ack) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.pause(room, id, !!paused);
      }, ack),
    );

    socket.on('wish', (card) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.wish(room, id, card === null ? null : (String(card) as Card));
      }, undefined),
    );

    socket.on('react', (key) =>
      attempt(() => {
        const [room, id] = seatedRoom();
        rooms.react(room, id, String(key) as ReactionKey);
      }, undefined),
    );

    socket.on('disconnect', () => attempt(() => leave(false), undefined));
  });

  return rooms;
}

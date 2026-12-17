// Terran game server: serves the web app and runs games over socket.io.
// Works the same on the internet or on a home wifi network.

import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { GameError } from '../shared/engine';
import type { ClientToServer, ServerToClient } from '../shared/protocol';
import { RoomManager, type Room } from './rooms';

const PORT = Number(process.env.PORT ?? 3000);
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../../dist');

const app = express();
app.get('/health', (_req, res) => res.send('ok'));
app.use(express.static(dist));
app.get(/^\/(?!socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

const http = createServer(app);
const io = new Server<ClientToServer, ServerToClient>(http, { cors: { origin: true } });

// socket id -> where it sits
const seats = new Map<string, { room: string; playerId: string }>();

const rooms = new RoomManager({
  onRoom(room) {
    io.to(room.code).emit('room', rooms.info(room));
  },
  onGame(room) {
    for (const [sid, seat] of seats) {
      if (seat.room !== room.code) continue;
      io.to(sid).emit('game', rooms.update(room, seat.playerId));
    }
  },
});

function attempt(fn: () => void, ack?: (r: { ok: false; error: string } | { ok: true }) => void) {
  try {
    fn();
    ack?.({ ok: true });
  } catch (e) {
    const error = e instanceof GameError ? e.message : 'Something went wrong';
    if (!(e instanceof GameError)) console.error(e);
    ack?.({ ok: false, error });
  }
}

io.on('connection', (socket) => {
  const seatedRoom = (): [Room, string] => {
    const seat = seats.get(socket.id);
    const room = seat && rooms.get(seat.room);
    if (!seat || !room) throw new GameError('You are not in a room');
    return [room, seat.playerId];
  };

  const sit = (room: Room, playerId: string) => {
    const old = seats.get(socket.id);
    if (old && old.room !== room.code) leave();
    seats.set(socket.id, { room: room.code, playerId });
    socket.join(room.code);
    socket.emit('room', rooms.info(room));
    socket.emit('game', rooms.update(room, playerId));
  };

  const leave = () => {
    const seat = seats.get(socket.id);
    if (!seat) return;
    seats.delete(socket.id);
    socket.leave(seat.room);
    const room = rooms.get(seat.room);
    // Only mark the player gone if they have no other open tab in the room.
    const stillHere = [...seats.values()].some((s) => s.room === seat.room && s.playerId === seat.playerId);
    if (room && !stillHere) rooms.disconnect(room, seat.playerId);
  };

  socket.on('createRoom', ({ playerId, name }, ack) => {
    if (typeof playerId !== 'string' || !playerId) return ack({ ok: false, error: 'Missing player id' });
    leave();
    const room = rooms.create(playerId, name);
    sit(room, playerId);
    ack({ ok: true, code: room.code });
  });

  socket.on('joinRoom', ({ code, playerId, name }, ack) =>
    attempt(() => {
      const room = rooms.get(String(code ?? '')) ?? (() => { throw new GameError('No room with that code'); })();
      if (typeof playerId !== 'string' || !playerId) throw new GameError('Missing player id');
      rooms.join(room, playerId, name);
      sit(room, playerId);
    }, ack),
  );

  socket.on('leaveRoom', () => {
    leave();
    socket.emit('room', null);
    socket.emit('game', null);
  });

  socket.on('listRooms', (ack) => ack(rooms.publicRooms()));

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

  socket.on('addBot', (ack) =>
    attempt(() => {
      const [room, id] = seatedRoom();
      rooms.addBot(room, id);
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

  socket.on('action', (action, ack) =>
    attempt(() => {
      const [room, id] = seatedRoom();
      rooms.act(room, id, action);
    }, ack),
  );

  socket.on('disconnect', leave);
});

setInterval(() => rooms.sweep(), 10 * 60_000).unref();

http.listen(PORT, '0.0.0.0', () => {
  console.log(`Terran is running on port ${PORT}.`);
  console.log(`  On this computer:   http://localhost:${PORT}`);
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  On your wifi:       http://${a.address}:${PORT}`);
    }
  }
});

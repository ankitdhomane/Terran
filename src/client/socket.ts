import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, GameUpdate, RoomInfo, ServerToClient } from '../shared/protocol';

export const socket: Socket<ServerToClient, ClientToServer> = io({ autoConnect: true });

function makeId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const playerId: string = (() => {
  let id = localStorage.getItem('terran.playerId');
  if (!id) {
    id = makeId();
    localStorage.setItem('terran.playerId', id);
  }
  return id;
})();

export const savedName = () => localStorage.getItem('terran.name') ?? '';
export const saveName = (n: string) => localStorage.setItem('terran.name', n);

export function useServer() {
  const [connected, setConnected] = useState(socket.connected);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [game, setGame] = useState<GameUpdate | null>(null);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      // Rejoin the room we were in after a reload or a dropped connection.
      const code = sessionStorage.getItem('terran.room');
      if (code) socket.emit('joinRoom', { code, playerId, name: savedName() }, (r) => {
        if (!r.ok) sessionStorage.removeItem('terran.room');
      });
    };
    const onDisconnect = () => setConnected(false);
    const onRoom = (r: RoomInfo | null) => {
      setRoom(r);
      if (r) sessionStorage.setItem('terran.room', r.code);
      else sessionStorage.removeItem('terran.room');
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room', onRoom);
    socket.on('game', setGame);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room', onRoom);
      socket.off('game', setGame);
    };
  }, []);

  return { connected, room, game };
}

import { useCallback, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, GameUpdate, RoomInfo, ServerToClient } from '@shared/protocol';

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

/** Why we are not back in our room after a reconnect, so the banner can offer a retry. */
export interface RejoinProblem {
  code: string;
  error: string;
}

const ROOM_KEY = 'terran.room';

export function useServer() {
  const [connected, setConnected] = useState(socket.connected);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [game, setGame] = useState<GameUpdate | null>(null);
  const [rejoinProblem, setRejoinProblem] = useState<RejoinProblem | null>(null);

  // Rejoin the room we were in after a reload or a dropped connection.
  const rejoin = useCallback((code: string) => {
    socket.emit('joinRoom', { code, playerId, name: savedName() }, (r) => {
      if (r.ok) return setRejoinProblem(null);
      // The room is gone (for example the server restarted), so drop the stale screen and say why.
      sessionStorage.removeItem(ROOM_KEY);
      setRoom(null);
      setGame(null);
      setRejoinProblem({ code, error: r.error });
    });
  }, []);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      const code = sessionStorage.getItem(ROOM_KEY);
      if (code) rejoin(code);
    };
    const onDisconnect = () => setConnected(false);
    const onRoom = (r: RoomInfo | null) => {
      setRoom(r);
      if (r) {
        sessionStorage.setItem(ROOM_KEY, r.code);
        setRejoinProblem(null);
      } else sessionStorage.removeItem(ROOM_KEY);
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
  }, [rejoin]);

  /** The Reconnect button: retry the connection now instead of waiting for the next automatic try, then rejoin. */
  const reconnect = useCallback(() => {
    if (!socket.connected) {
      if (rejoinProblem) sessionStorage.setItem(ROOM_KEY, rejoinProblem.code);
      socket.disconnect().connect();
    } else if (rejoinProblem) rejoin(rejoinProblem.code);
  }, [rejoinProblem, rejoin]);

  const dismissRejoinProblem = useCallback(() => setRejoinProblem(null), []);

  return { connected, room, game, rejoinProblem, reconnect, dismissRejoinProblem };
}

export type ServerState = ReturnType<typeof useServer>;

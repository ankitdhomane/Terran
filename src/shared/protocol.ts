// Messages between the browser and the server (socket.io).

import type { GameView } from './engine';
import type { Action, GameSettings } from './types';

export interface Member {
  id: string;
  name: string;
  connected: boolean;
  bot?: boolean;
}

export interface RoomInfo {
  code: string;
  hostId: string;
  members: Member[];
  settings: GameSettings;
  started: boolean;
}

export interface GameUpdate {
  view: GameView;
  deadline: number | null; // ms timestamp when the turn timer runs out
  serverNow: number;
}

export interface PublicRoom {
  code: string;
  host: string;
  players: number;
  maxPlayers: number;
}

export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

export interface ClientToServer {
  createRoom: (p: { playerId: string; name: string }, ack: Ack<{ code: string }>) => void;
  joinRoom: (p: { code: string; playerId: string; name: string }, ack: Ack) => void;
  leaveRoom: () => void;
  listRooms: (ack: (rooms: PublicRoom[]) => void) => void;
  updateSettings: (settings: GameSettings, ack: Ack) => void;
  startGame: (ack: Ack) => void;
  addBot: (ack: Ack) => void;
  removeBot: (botId: string, ack: Ack) => void;
  action: (action: Action, ack: Ack) => void;
  newGame: (ack: Ack) => void;
  rematch: (sameMap: boolean, ack: Ack) => void;
}

export interface ServerToClient {
  room: (room: RoomInfo | null) => void;
  game: (update: GameUpdate | null) => void;
}

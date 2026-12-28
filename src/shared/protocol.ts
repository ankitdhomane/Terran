// Messages between the browser and the server (socket.io).

import type { GameView } from './engine';
import type { Action, Card, GameSettings, GameState, Phase } from './types';

/** How well a bot plays (Ankit's ask). */
export const BOT_LEVELS = ['easy', 'normal', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export interface Member {
  id: string;
  name: string;
  connected: boolean;
  bot?: boolean;
  /** Bots only; Normal when missing. */
  level?: BotLevel;
}

export interface RoomInfo {
  code: string;
  hostId: string;
  members: Member[];
  settings: GameSettings;
  started: boolean;
  /** Your own seat's id (each player gets their own copy of the room info). */
  you?: string;
  /** Wins so far in this room, game after game (rematches keep counting). */
  series?: Series;
  /** The guided first game. */
  tutorial?: boolean;
}

/** The room's running scoreboard. */
export interface Series {
  games: number;
  wins: Record<string, number>;
  /** Names as they were when each player last played, so someone who left still shows. */
  names: Record<string, string>;
}

/** "I need ore": a player's wish bubble, seen by everyone until it runs out or they clear it. */
export interface Wish {
  player: string;
  card: Card;
  until: number;
}
export const WISH_MS = 45_000;

export interface GameUpdate {
  view: GameView;
  deadline: number | null; // ms timestamp when the turn timer runs out
  serverNow: number;
  /** The host has paused the game: no timers, no moves. */
  paused?: boolean;
  /** Open trade wishes. */
  wishes?: Wish[];
}

/** Quick reactions a player can pop over their picture (instead of chat). */
export const REACTIONS = ['nice', 'ouch', 'trade', 'gg', 'laugh', 'wow'] as const;
export type ReactionKey = (typeof REACTIONS)[number];
export interface Reaction {
  player: string;
  key: ReactionKey;
  at: number;
}

export interface PublicRoom {
  code: string;
  host: string;
  players: number;
  maxPlayers: number;
}

/** A running game you have a seat in, so the home page can take you back to it. */
export interface MyGame {
  code: string;
  /** The other players' names. */
  others: string[];
}

/** One step of a finished game's replay: the public board and scores right after a move. */
export interface ReplayFrame {
  t: number; // ms timestamp
  turn: number;
  current: number; // index into the game's players
  phase: Phase;
  dice: [number, number] | null;
  roads: GameState['roads'];
  buildings: GameState['buildings'];
  raiderTile: number;
  grandRoute: string | null;
  strongestGuard: string | null;
  points: Record<string, number>; // including hidden Victory Point cards (replays are only shown after the game)
  hands: Record<string, number>; // resource cards held
  text: string[]; // log lines written by this move
}

export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

export interface ClientToServer {
  createRoom: (p: { playerId: string; name: string }, ack: Ack<{ code: string }>) => void;
  joinRoom: (p: { code: string; playerId: string; name: string }, ack: Ack) => void;
  leaveRoom: () => void;
  listRooms: (ack: (rooms: PublicRoom[]) => void) => void;
  /** The running game this player still has a seat in, if any. */
  findMyGame: (p: { playerId: string }, ack: Ack<{ game: MyGame | null }>) => void;
  updateSettings: (settings: GameSettings, ack: Ack) => void;
  startGame: (ack: Ack) => void;
  addBot: (ack: Ack) => void;
  removeBot: (botId: string, ack: Ack) => void;
  /** Start the guided first game in your new room. */
  startTutorial: (ack: Ack) => void;
  setBotLevel: (botId: string, level: BotLevel, ack: Ack) => void;
  action: (action: Action, ack: Ack) => void;
  newGame: (ack: Ack) => void;
  rematch: (sameMap: boolean, ack: Ack) => void;
  getReplay: (ack: Ack<{ frames: ReplayFrame[] }>) => void;
  /** Hold the dice while you look at a card before rolling (true), or let them roll again soon (false). */
  holdRoll: (on: boolean) => void;
  /** Host only: pause or resume the game. */
  pause: (paused: boolean, ack: Ack) => void;
  react: (key: ReactionKey) => void;
  /** Show (or with null, clear) your trade wish. */
  wish: (card: Card | null) => void;
}

export interface ServerToClient {
  room: (room: RoomInfo | null) => void;
  game: (update: GameUpdate | null) => void;
  reaction: (r: Reaction) => void;
}

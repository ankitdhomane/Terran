// Room and game bookkeeping, independent of socket.io so it can be tested directly.

import { GameError, actingPlayers, applyAction, autoAct, bankRate, createGame, nextTradeDeadline, tickTrades, totalPoints, viewFor } from '../shared/engine';
import { BOT_LEVELS, REACTIONS, type BotLevel, type GameUpdate, type Member, type PublicRoom, type Reaction, type ReactionKey, type ReplayFrame, type RoomInfo, type Series, type Wish, WISH_MS } from '../shared/protocol';
import { botAction, botName, botWaiting } from './bot';
import { DEFAULT_SETTINGS, GOODS, GUILDS, MODE_MAX_PLAYERS, POINTS_RANGE, RESOURCES, countTotal, type Card, type Action, type GameSettings, type GameState, type Guild, type MapId } from '../shared/types';
import { MAPS, mapAllows } from '../shared/maps';
import { decodeCustom } from '../shared/customMap';
import { capitalSpots, earnsCapital, guildBlocker, isFrontier } from '../shared/frontier';
import { redealFog } from '../shared/board';
import { Rng } from '../shared/rng';

const DISCONNECTED_GRACE_MS = 30_000;
/** The dice roll themselves if the player hasn't rolled this long after their turn starts. */
export const AUTO_ROLL_MS = 8_000;
/** Opening a card before rolling holds the dice this long at most. */
export const ROLL_HOLD_MS = 30_000;
/** Shortest gap between two quick reactions from one player. */
const REACTION_GAP_MS = 1_500;
/** Moving the Raider and picking whom to rob always has its own short timer, even with the turn timer off. */
export const RAIDER_MS = 10_000;
/** Any move made with less than this left on the turn timer tops it back up to this much. */
export const LAST_MOVE_GRACE_MS = 10_000;
/** How long a lobby seat is held after a dropped connection, so a page reload doesn't lose your room. */
export const LOBBY_GRACE_MS = 30_000;
/** How soon the turn timer tries again if acting for a player ever fails. */
const AUTO_RETRY_MS = 5_000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface Room {
  code: string;
  hostId: string;
  members: Member[];
  settings: GameSettings;
  game: GameState | null;
  timer: NodeJS.Timeout | null;
  /** Fires when an open trade offer times out. */
  tradeTimer?: NodeJS.Timeout | null;
  botTimer: NodeJS.Timeout | null;
  /** Lobby players whose connection dropped, and the timer that removes them if they don't come back. */
  dropTimers: Map<string, NodeJS.Timeout>;
  deadline: number | null;
  /** The turn timer pushed back by a last-second move, for the phase that started at `phaseStartedAt`. */
  grace?: { phaseStartedAt: number; until: number } | null;
  lastActive: number;
  /** Every move of the current game, for the replay after it ends. */
  frames: ReplayFrame[];
  /** Balanced dice left in the shoe when the last game ended; the next game in this room deals on from it. */
  diceShoe?: number[];
  /** The board as it was dealt at the start of the current game, before any Surveyor swaps, for a same-map rematch. */
  startBoard?: GameState['board'];
  /** Frontier: a player choosing the Town for a Capital, so running out of time can choose for them. */
  capitalPick?: { player: string; guild: Guild; turn: number } | null;
  /** The player looking at a card before rolling holds the dice until `until`. */
  rollHold?: { phaseStartedAt: number; until: number } | null;
  /** When the host paused the game, or null while it runs. */
  pausedAt?: number | null;
  /** When each player last sent a quick reaction. */
  lastReaction?: Map<string, number>;
  /** Wins game after game in this room. */
  series?: Series;
  /** When the game already counted in the series started, so each game counts once. */
  countedAt?: number;
  /** Open "I need ..." wishes, by player. */
  wishes?: Map<string, Wish>;
  /** A guided first game: the human goes first, and the dice and a few gifts set up each lesson. */
  tutorial?: boolean;
  /** The turn whose roll the tutorial already set up. */
  coachedTurn?: number;
}

/** Longest replay kept per game; a very long game keeps its first and latest moves. */
const MAX_FRAMES = 5000;

export function frameOf(g: GameState, prev: GameState | null): ReplayFrame {
  // Log lines this move added (the log is capped, so compare from the end).
  const before = prev?.log ?? [];
  const lastSeen = before[before.length - 1];
  let from = 0;
  if (lastSeen) {
    // Entries are copied on every move, so match by content, scanning back from the end.
    for (let i = g.log.length - 1; i >= 0; i--) {
      const l = g.log[i];
      if (l.t === lastSeen.t && l.text === lastSeen.text && l.player === lastSeen.player) {
        from = i + 1;
        break;
      }
    }
  }
  return {
    t: g.log[g.log.length - 1]?.t ?? Date.now(),
    turn: g.turnNumber,
    current: g.current,
    phase: g.phase,
    dice: g.dice,
    roads: { ...g.roads },
    buildings: structuredClone(g.buildings),
    raiderTile: g.raiderTile,
    grandRoute: g.grandRoute,
    strongestGuard: g.strongestGuard,
    points: Object.fromEntries(g.players.map((p) => [p.id, totalPoints(g, p.id)])),
    hands: Object.fromEntries(g.players.map((p) => [p.id, countTotal(p.hand)])),
    text: g.log.slice(from).slice(-8).map((l) => l.text),
  };
}

export interface RoomEvents {
  onRoom(room: Room): void;
  onGame(room: Room): void;
  onReaction?(room: Room, reaction: Reaction): void;
}

/** Turns untrusted settings from a client into valid ones, falling back to defaults. */
export function clampSettings(input: unknown): GameSettings {
  const given = typeof input === 'object' && input !== null ? (input as Partial<GameSettings>) : {};
  const s = { ...DEFAULT_SETTINGS, ...given };
  const clamp = (v: number, lo: number, hi: number, d: number) =>
    Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d;
  const mode = s.mode === 'frontier' ? 'frontier' : 'classic';
  const maxPlayers = clamp(s.maxPlayers, 2, MODE_MAX_PLAYERS[mode], 4);
  // A map maker map only needs a code that reads; the engine checks the rest when the game starts.
  const custom = s.mapId === 'custom' && !!decodeCustom(typeof s.customMap === 'string' ? s.customMap : null);
  return {
    mapId: custom ? 'custom' : s.mapId === 'random' || (Object.hasOwn(MAPS, s.mapId) && mapAllows(s.mapId as MapId, mode)) ? s.mapId : 'auto',
    ...(custom ? { customMap: typeof s.customMap === 'string' ? s.customMap : '' } : {}),
    maxPlayers,
    privateGame: !!s.privateGame,
    pointsToWin: clamp(s.pointsToWin, POINTS_RANGE.min, POINTS_RANGE.max, 10),
    discardLimit: clamp(s.discardLimit, 5, 20, 7),
    turnTimerSeconds: [0, 30, 60, 90, 120, 180].includes(s.turnTimerSeconds) ? s.turnTimerSeconds : 60,
    extraBuildPhase: !!s.extraBuildPhase,
    hideBankCards: !!s.hideBankCards,
    friendlyRaider: !!s.friendlyRaider,
    balancedDice: !!s.balancedDice,
    catchUpCard: !!s.catchUpCard,
    mode,
  };
}

export class RoomManager {
  rooms = new Map<string, Room>();
  constructor(private events: RoomEvents) {}

  private newCode() {
    for (;;) {
      let code = '';
      for (let i = 0; i < 5; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  get(code: string) {
    return this.rooms.get(code.toUpperCase().trim());
  }

  create(playerId: string, name: string): Room {
    const room: Room = {
      code: this.newCode(),
      hostId: playerId,
      members: [{ id: playerId, name: cleanName(name), connected: true }],
      settings: { ...DEFAULT_SETTINGS },
      game: null,
      timer: null,
      botTimer: null,
      dropTimers: new Map(),
      deadline: null,
      lastActive: Date.now(),
      frames: [],
    };
    this.rooms.set(room.code, room);
    return room;
  }

  join(room: Room, playerId: string, name: string) {
    const existing = room.members.find((m) => m.id === playerId);
    if (existing) {
      this.cancelDrop(room, playerId);
      existing.connected = true;
      if (!room.game) existing.name = cleanName(name);
    } else {
      if (room.game) throw new GameError('This game has already started');
      if (room.members.length >= room.settings.maxPlayers) throw new GameError('This room is full');
      room.members.push({ id: playerId, name: uniqueName(room, cleanName(name)), connected: true });
    }
    room.lastActive = Date.now();
    this.events.onRoom(room);
    this.schedule(room);
    this.scheduleBots(room); // bots pause while no human is connected, so wake them up
  }

  /** The player chose to leave: free their lobby seat now, or mark them offline in a running game. */
  leave(room: Room, playerId: string) {
    if (!room.members.some((x) => x.id === playerId)) return;
    if (room.game) return this.disconnect(room, playerId);
    this.cancelDrop(room, playerId);
    this.dropFromLobby(room, playerId);
  }

  /**
   * The player's connection dropped (closed tab, reload, flaky network). They keep their seat: in a game the
   * turn timer covers them, and in the lobby the seat is held for LOBBY_GRACE_MS so a reload can rejoin.
   */
  disconnect(room: Room, playerId: string) {
    const m = room.members.find((x) => x.id === playerId);
    if (!m) return;
    m.connected = false;
    if (!room.game) {
      this.cancelDrop(room, playerId);
      room.dropTimers.set(
        playerId,
        setTimeout(() => {
          room.dropTimers.delete(playerId);
          if (!room.game && room.members.find((x) => x.id === playerId)?.connected === false) this.dropFromLobby(room, playerId);
        }, LOBBY_GRACE_MS),
      );
    }
    this.events.onRoom(room);
    this.schedule(room);
  }

  private cancelDrop(room: Room, playerId: string) {
    const t = room.dropTimers.get(playerId);
    if (t) clearTimeout(t);
    room.dropTimers.delete(playerId);
  }

  private dropFromLobby(room: Room, playerId: string) {
    room.members = room.members.filter((x) => x.id !== playerId);
    const humans = room.members.filter((x) => !x.bot);
    if (!humans.length) return this.remove(room);
    if (room.hostId === playerId) room.hostId = (humans.find((x) => x.connected) ?? humans[0]).id;
    this.events.onRoom(room);
  }

  addBot(room: Room, playerId: string) {
    if (playerId !== room.hostId) throw new GameError('Only the host can add bots');
    if (room.game) throw new GameError('The game has already started');
    if (room.members.length >= room.settings.maxPlayers) throw new GameError('The room is full. Raise Max players first.');
    const id = `bot-${Math.random().toString(36).slice(2, 10)}`;
    // A new bot plays at the level of the last one added, so filling a table takes one choice.
    const level = [...room.members].reverse().find((m) => m.bot)?.level ?? 'normal';
    room.members.push({ id, name: botName(room.members.map((m) => m.name)), connected: true, bot: true, level });
    this.events.onRoom(room);
  }

  setBotLevel(room: Room, playerId: string, botId: string, level: BotLevel) {
    if (playerId !== room.hostId) throw new GameError('Only the host can change bots');
    if (room.game) throw new GameError('The game has already started');
    const bot = room.members.find((m) => m.id === botId && m.bot) ?? fail('That is not a bot');
    if (!BOT_LEVELS.includes(level)) throw new GameError('Unknown bot level');
    bot.level = level;
    this.events.onRoom(room);
  }

  removeBot(room: Room, playerId: string, botId: string) {
    if (playerId !== room.hostId) throw new GameError('Only the host can remove bots');
    if (room.game) throw new GameError('The game has already started');
    if (!room.members.find((m) => m.id === botId)?.bot) throw new GameError('That is not a bot');
    room.members = room.members.filter((m) => m.id !== botId);
    this.events.onRoom(room);
  }

  updateSettings(room: Room, playerId: string, settings: unknown) {
    if (playerId !== room.hostId) throw new GameError('Only the host can change settings');
    if (room.game) throw new GameError('The game has started');
    const next = clampSettings(settings);
    if (next.maxPlayers < room.members.length)
      throw new GameError(
        next.mode === 'frontier' && room.members.length > MODE_MAX_PLAYERS.frontier
          ? `Frontier is for up to ${MODE_MAX_PLAYERS.frontier} players`
          : 'More players have already joined',
      );
    room.settings = next;
    this.events.onRoom(room);
  }

  start(room: Room, playerId: string) {
    if (playerId !== room.hostId) throw new GameError('Only the host can start the game');
    if (room.game) throw new GameError('The game has already started');
    if (room.members.length < 2) throw new GameError('You need at least 2 players');
    room.game = createGame(room.members, room.settings, Math.floor(Math.random() * 2 ** 31), Date.now(), undefined, room.diceShoe);
    room.startBoard = structuredClone(room.game.board);
    room.wishes?.clear();
    room.lastActive = Date.now();
    this.events.onRoom(room);
    this.changed(room);
  }

  /**
   * Starts the guided first game: Small Isle with two Easy bots, no turn timer, and you go first.
   * The dice and small gifts (see `coach`) make sure each lesson comes up: a paying roll, a bank
   * trade, a road and a 7.
   */
  startTutorial(room: Room, playerId: string) {
    if (playerId !== room.hostId) throw new GameError('Only the host can start the game');
    if (room.game) throw new GameError('The game has already started');
    room.members = room.members.filter((m) => m.id === playerId);
    room.settings = { ...DEFAULT_SETTINGS, mapId: 'smallIsle', maxPlayers: 3, turnTimerSeconds: 0, balancedDice: true, extraBuildPhase: false, privateGame: true };
    for (let i = 0; i < 2; i++) {
      room.members.push({ id: `bot-${Math.random().toString(36).slice(2, 10)}`, name: botName(room.members.map((m) => m.name)), connected: true, bot: true, level: 'easy' });
    }
    room.tutorial = true;
    let game: GameState;
    let seed = Math.floor(Math.random() * 2 ** 31);
    do game = createGame(room.members, room.settings, seed++, Date.now());
    while (game.players[0].id !== playerId);
    room.game = game;
    room.startBoard = structuredClone(game.board);
    room.lastActive = Date.now();
    this.events.onRoom(room);
    this.changed(room);
  }

  /** Tutorial only: sets up the next lesson for the human player. */
  private coach(room: Room) {
    const g = room.game;
    if (!room.tutorial || !g || g.phase === 'ended') return;
    const me = room.members.find((m) => !m.bot);
    const p = me && g.players.find((x) => x.id === me.id);
    if (!p || g.players[g.current].id !== p.id) return;
    const st = g.stats.players[p.id];
    const rolls = st?.rolls ?? 0;
    if (g.phase === 'roll') {
      // First roll pays you; the second is a 7 so you meet the Raider.
      const total = rolls === 0 ? payingTotal(g, p.id) : rolls === 1 ? 7 : null;
      if (total && room.coachedTurn !== g.turnNumber) {
        room.coachedTurn = g.turnNumber;
        const a = Math.max(1, total - 6);
        g.diceDeck = [...g.diceDeck, a * 10 + (total - a)];
      }
      return;
    }
    if (g.phase !== 'main' || rolls !== 1) return;
    const gift = (r: (typeof RESOURCES)[number], n: number) => {
      const give = Math.min(n, g.bank[r]);
      g.bank[r] -= give;
      p.hand[r] += give;
    };
    if (!st.bankTrades) {
      // Enough of one card to try a bank trade at that card's rate (4:1, or less with a harbor).
      const most = RESOURCES.reduce((a, b) => (p.hand[b] > p.hand[a] ? b : a));
      const rate = bankRate(g, p.id, most);
      if (p.hand[most] < rate) gift(most, rate - p.hand[most]);
    } else if (!st.roadsBuilt) {
      // And what a road needs.
      if (!p.hand.timber) gift('timber', 1);
      if (!p.hand.clay) gift('clay', 1);
    }
  }

  newGame(room: Room, playerId: string) {
    this.claimHostAfterGame(room, playerId);
    room.tutorial = false;
    if (room.game?.phase !== 'ended') throw new GameError('The current game is still running');
    room.diceShoe = room.game.diceDeck;
    room.game = null;
    room.members = room.members.filter((m) => m.connected);
    this.clearTimer(room);
    this.events.onRoom(room);
    this.events.onGame(room);
  }

  /**
   * Only the host starts the next game, but if the host has left, the first connected player to ask takes over,
   * so a finished game is never stuck waiting for someone who is gone.
   */
  private claimHostAfterGame(room: Room, playerId: string) {
    if (playerId === room.hostId) return;
    const host = room.members.find((m) => m.id === room.hostId);
    const me = room.members.find((m) => m.id === playerId);
    if (host?.connected || !me || me.bot || !me.connected) throw new GameError('Only the host can start a new game');
    room.hostId = playerId;
  }

  /** Starts the next game straight away with everyone still here, on a new board or the same one. */
  rematch(room: Room, playerId: string, sameMap: boolean) {
    this.claimHostAfterGame(room, playerId);
    const old = room.game;
    if (old?.phase !== 'ended') throw new GameError('The current game is still running');
    room.members = room.members.filter((m) => m.connected);
    if (room.members.length < 2) throw new GameError('You need at least 2 players');
    room.tutorial = false; // the lesson is over: the next game is a normal one
    room.diceShoe = old.diceDeck;
    const seed = Math.floor(Math.random() * 2 ** 31);
    // On a fog map everyone saw the hidden tiles when the last game ended, so those are dealt again.
    const last = room.startBoard ?? old.board;
    const board = sameMap ? redealFog(last, old.startFog ?? [], new Rng(seed)) : undefined;
    room.game = createGame(room.members, room.settings, seed, Date.now(), board, room.diceShoe);
    room.startBoard = structuredClone(room.game.board);
    room.wishes?.clear();
    room.lastActive = Date.now();
    this.events.onRoom(room);
    this.changed(room);
  }

  act(room: Room, playerId: string, action: Action) {
    if (!room.game) throw new GameError('The game has not started');
    if (room.pausedAt) throw new GameError('The host has paused the game');
    const before = room.game;
    room.game = applyAction(room.game, playerId, action);
    const now = Date.now();
    room.lastActive = now;
    // A move in the last seconds (a build, an accepted trade, a card) gives everyone 10 more seconds,
    // so the turn doesn't end the moment something happens.
    const g = room.game;
    const limit = room.settings.turnTimerSeconds * 1000;
    if (limit && g.phase !== 'ended' && g.phase === before.phase && g.phaseStartedAt === before.phaseStartedAt) {
      const due = Math.max(g.phaseStartedAt + limit, room.grace?.phaseStartedAt === g.phaseStartedAt ? room.grace.until : 0);
      if (due - now < LAST_MOVE_GRACE_MS) room.grace = { phaseStartedAt: g.phaseStartedAt, until: now + LAST_MOVE_GRACE_MS };
    }
    this.changed(room);
  }

  update(room: Room, playerId: string): GameUpdate | null {
    if (!room.game) return null;
    const now = Date.now();
    const wishes = [...(room.wishes?.values() ?? [])].filter((w) => w.until > now);
    return {
      view: viewFor(room.game, playerId),
      deadline: room.deadline,
      serverNow: now,
      ...(room.pausedAt ? { paused: true } : {}),
      ...(wishes.length ? { wishes } : {}),
    };
  }

  /** The player about to roll opened a card: hold the dice for a while, or let them roll soon after closing it. */
  holdRoll(room: Room, playerId: string, on: boolean) {
    const g = room.game;
    if (!g || g.phase !== 'roll' || g.players[g.current].id !== playerId || room.pausedAt) return;
    const now = Date.now();
    room.rollHold = { phaseStartedAt: g.phaseStartedAt, until: on ? Math.min(now + ROLL_HOLD_MS, g.phaseStartedAt + 2 * ROLL_HOLD_MS) : now + 3_000 };
    this.schedule(room);
    this.events.onGame(room);
  }

  /** Remembers that a player is choosing the Town for a Capital (or, with null, that they stopped). */
  pickingCapital(room: Room, playerId: string, guild: Guild | null) {
    const g = room.game;
    if (guild === null) {
      if (room.capitalPick?.player === playerId) room.capitalPick = null;
      return;
    }
    if (!g || !GUILDS.includes(guild) || !canBuyCapital(g, playerId, guild)) return;
    room.capitalPick = { player: playerId, guild, turn: g.turnNumber };
  }

  /** The host pauses or resumes the game. Timers stop while paused and pick up where they were. */
  pause(room: Room, playerId: string, paused: boolean) {
    // If the host is gone, anyone still at the table may resume, so a paused game is never stuck.
    const hostHere = room.members.find((m) => m.id === room.hostId)?.connected;
    if (playerId !== room.hostId && (paused || hostHere)) throw new GameError('Only the host can pause the game');
    const g = room.game;
    if (!g || g.phase === 'ended') throw new GameError('There is no game running');
    if (paused === !!room.pausedAt) return;
    const now = Date.now();
    if (paused) {
      room.pausedAt = now;
      this.clearTimer(room);
      if (room.botTimer) clearTimeout(room.botTimer);
      room.botTimer = null;
      this.events.onGame(room);
      return;
    }
    const gap = now - room.pausedAt!;
    room.pausedAt = null;
    room.game = { ...g, phaseStartedAt: g.phaseStartedAt + gap, trades: g.trades.map((t) => ({ ...t, expiresAt: t.expiresAt + gap })) };
    if (room.grace?.phaseStartedAt === g.phaseStartedAt) room.grace = { phaseStartedAt: g.phaseStartedAt + gap, until: room.grace.until + gap };
    if (room.rollHold?.phaseStartedAt === g.phaseStartedAt) room.rollHold = { phaseStartedAt: g.phaseStartedAt + gap, until: room.rollHold.until + gap };
    this.lastRecorded.set(room, room.game);
    this.schedule(room);
    this.events.onGame(room);
    this.scheduleBots(room);
  }

  /** A quick reaction over a player's picture. A little spacing stops anyone flooding the table. */
  react(room: Room, playerId: string, key: ReactionKey) {
    if (!REACTIONS.includes(key) || !room.members.some((m) => m.id === playerId)) return;
    const now = Date.now();
    room.lastReaction ??= new Map();
    if (now - (room.lastReaction.get(playerId) ?? 0) < REACTION_GAP_MS) return;
    room.lastReaction.set(playerId, now);
    this.events.onReaction?.(room, { player: playerId, key, at: now });
  }

  info(room: Room): RoomInfo {
    return {
      code: room.code,
      hostId: room.hostId,
      members: room.members,
      settings: room.settings,
      started: !!room.game,
      ...(room.tutorial ? { tutorial: true } : {}),
      ...(room.series ? { series: room.series } : {}),
    };
  }

  publicRooms(): PublicRoom[] {
    return [...this.rooms.values()]
      .filter((r) => !r.game && !r.settings.privateGame)
      .map((r) => ({
        code: r.code,
        host: r.members.find((m) => m.id === r.hostId)?.name ?? '?',
        players: r.members.length,
        maxPlayers: r.settings.maxPlayers,
      }));
  }

  /** "I need ore": shown over the player's picture for everyone, until it runs out or they clear it. */
  wish(room: Room, playerId: string, card: Card | null) {
    const g = room.game;
    if (!g || g.phase === 'ended' || !g.players.some((p) => p.id === playerId)) return;
    const cards: readonly string[] = isFrontier(g) ? [...RESOURCES, ...GOODS] : RESOURCES;
    room.wishes ??= new Map();
    if (card === null) room.wishes.delete(playerId);
    else if (cards.includes(card)) room.wishes.set(playerId, { player: playerId, card, until: Date.now() + WISH_MS });
    else return;
    this.events.onGame(room);
  }

  /** Counts a finished game in the room's scoreboard, once. */
  private tally(room: Room) {
    const g = room.game;
    if (!g || g.phase !== 'ended' || !g.winner || room.countedAt === g.stats.startedAt) return;
    room.countedAt = g.stats.startedAt;
    const series = (room.series ??= { games: 0, wins: {}, names: {} });
    series.games++;
    for (const p of g.players) {
      series.names[p.id] = p.name;
      series.wins[p.id] ??= 0;
    }
    series.wins[g.winner]++;
    room.wishes?.clear();
    this.events.onRoom(room);
  }

  private changed(room: Room) {
    this.coach(room);
    this.tally(room);
    this.record(room);
    this.schedule(room);
    this.events.onGame(room);
    this.scheduleBots(room);
  }

  private lastRecorded = new WeakMap<Room, GameState>();

  /** Adds a replay frame for the move that just happened. */
  private record(room: Room) {
    const g = room.game;
    if (!g) return;
    const prev = this.lastRecorded.get(room) ?? null;
    if (prev === g) return;
    if (!prev || prev.stats?.startedAt !== g.stats?.startedAt || g.turnNumber < prev.turnNumber) room.frames = []; // a new game
    room.frames.push(frameOf(g, room.frames.length ? prev : null));
    if (room.frames.length > MAX_FRAMES) room.frames.splice(1, 1);
    this.lastRecorded.set(room, g);
  }

  replay(room: Room): ReplayFrame[] {
    if (room.game?.phase !== 'ended') throw new GameError('The replay is ready when the game ends');
    return room.frames;
  }

  /** Lets bots take their next step after a short, human-feeling pause. */
  private scheduleBots(room: Room, delay = 900) {
    if (room.botTimer) clearTimeout(room.botTimer);
    room.botTimer = null;
    const g = room.game;
    if (!g || g.phase === 'ended' || !room.members.some((m) => m.bot) || !humansOnline(room) || room.pausedAt) return;
    room.botTimer = setTimeout(() => this.runBots(room), delay);
  }

  private runBots(room: Room) {
    room.botTimer = null;
    const g = room.game;
    if (!g || g.phase === 'ended' || !this.rooms.has(room.code) || !humansOnline(room) || room.pausedAt) return;
    for (const m of room.members) {
      if (!m.bot) continue;
      const action = botAction(g, m.id, m.level);
      if (!action) continue;
      try {
        room.game = applyAction(g, m.id, action);
      } catch (e) {
        console.error('bot action failed', m.name, action.type, e instanceof Error ? e.message : e);
        continue;
      }
      return this.changed(room);
    }
    // Safety net: if only bots are holding up the game and none could act, let the timer logic act for them.
    const acting = actingPlayers(g);
    const waiting = room.members.some((m) => m.bot && botWaiting(g, m.id, m.level));
    if (!waiting && acting.length && acting.every((id) => room.members.find((m) => m.id === id)?.bot)) {
      try {
        room.game = autoAct(g);
        this.changed(room);
      } catch (e) {
        console.error('bot fallback failed', e);
      }
    }
  }

  private clearTimer(room: Room) {
    if (room.timer) clearTimeout(room.timer);
    if (room.tradeTimer) clearTimeout(room.tradeTimer);
    room.timer = null;
    room.tradeTimer = null;
    room.deadline = null;
  }

  /** Sets the turn timer, or a shorter grace timer when the acting player is offline. */
  private schedule(room: Room) {
    this.clearTimer(room);
    const g = room.game;
    // Nobody is watching: pause the game rather than letting timers and bots play it out alone.
    if (!g || g.phase === 'ended' || !humansOnline(room) || room.pausedAt) return;
    const tradeDue = nextTradeDeadline(g);
    if (tradeDue !== null) room.tradeTimer = setTimeout(() => this.tradeTimeout(room), Math.max(0, tradeDue - Date.now()));
    const acting = actingPlayers(g);
    const offline = acting.some((id) => !room.members.find((m) => m.id === id)?.connected);
    const limit = room.settings.turnTimerSeconds * 1000;
    let deadline: number | null = limit ? g.phaseStartedAt + limit : null;
    if (deadline !== null && room.grace?.phaseStartedAt === g.phaseStartedAt) deadline = Math.max(deadline, room.grace.until);
    if (offline) deadline = Math.min(deadline ?? Infinity, Date.now() + DISCONNECTED_GRACE_MS);
    const autoRoll = g.phase === 'roll';
    const held = room.rollHold?.phaseStartedAt === g.phaseStartedAt ? room.rollHold.until : 0;
    if (autoRoll) deadline = Math.min(deadline ?? Infinity, Math.max(g.phaseStartedAt + AUTO_ROLL_MS, held));
    const raider = g.phase === 'moveRaider' || g.phase === 'steal';
    if (raider) deadline = Math.min(deadline ?? Infinity, g.phaseStartedAt + RAIDER_MS);
    if (deadline === null) return;
    room.deadline = limit || autoRoll || raider ? deadline : null;
    room.timer = setTimeout(() => this.timeout(room), Math.max(0, deadline - Date.now()));
  }

  private tradeTimeout(room: Room) {
    if (!room.game) return;
    const next = tickTrades(room.game);
    if (next !== room.game) {
      room.game = next;
      this.changed(room);
    } else this.schedule(room);
  }

  private timeout(room: Room) {
    if (!room.game || room.pausedAt) return;
    try {
      const g = finishCapitalPick(room.game, room.capitalPick);
      room.capitalPick = null;
      room.game = g.phase === 'ended' ? g : autoAct(g);
    } catch (e) {
      console.error('autoAct failed', e);
      // Never leave a room frozen with no timer running: try again shortly.
      if (this.rooms.has(room.code)) room.timer = setTimeout(() => this.timeout(room), AUTO_RETRY_MS);
      return;
    }
    this.changed(room);
  }

  remove(room: Room) {
    this.clearTimer(room);
    for (const t of room.dropTimers.values()) clearTimeout(t);
    room.dropTimers.clear();
    if (room.botTimer) clearTimeout(room.botTimer);
    this.rooms.delete(room.code);
  }

  /** Drops rooms nobody has touched for a while. */
  sweep(maxIdleMs = 6 * 3600_000) {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      const anyone = room.members.some((m) => m.connected && !m.bot);
      if (now - room.lastActive > maxIdleMs || (!anyone && now - room.lastActive > 3600_000)) this.remove(room);
    }
  }
}

const fail = (msg: string): never => {
  throw new GameError(msg);
};

/** True when this player may build now and their next level in this guild earns its Capital. */
function canBuyCapital(g: GameState, id: string, guild: Guild) {
  const builder = g.phase === 'main' ? g.current : g.phase === 'extraBuild' ? g.extraBuilder : null;
  return builder !== null && g.players[builder].id === id && !guildBlocker(g, id, guild) && earnsCapital(g, id, guild);
}

/** Time ran out while a player was choosing the Town for a Capital: buy the level and put it on a random one. */
function finishCapitalPick(g: GameState, pick: Room['capitalPick'], now = Date.now()): GameState {
  if (!pick || pick.turn !== g.turnNumber || !canBuyCapital(g, pick.player, pick.guild)) return g;
  const towns = capitalSpots(g, pick.player);
  return applyAction(g, pick.player, { type: 'buyGuildLevel', guild: pick.guild, vertex: towns[new Rng(g.rng ^ now).int(towns.length)] }, now);
}

const humansOnline = (room: Room) => room.members.some((m) => !m.bot && m.connected);

function cleanName(name: unknown) {
  return (typeof name === 'string' ? name : '').replace(/\s+/g, ' ').trim().slice(0, 20) || 'Player';
}

function uniqueName(room: Room, name: string) {
  let n = name;
  for (let i = 2; room.members.some((m) => m.name === n); i++) n = `${name} ${i}`;
  return n;
}

/** A dice total that pays this player from one of their opening Villages. */
function payingTotal(g: GameState, id: string): number {
  for (const t of g.board.tiles) {
    if (t.number === null || t.number === 7 || t.id === g.raiderTile) continue;
    if (t.vertices.some((v) => g.buildings[v]?.owner === id)) return t.number;
  }
  return 8;
}

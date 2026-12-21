// Your record, kept in this browser only (no accounts): games, wins, favourite map, best score
// and small achievements.

import type { GameView } from '@shared/engine';
import type { ReplayFrame } from '@shared/protocol';
import type { MapId } from '@shared/types';

const KEY = 'terran.record.v1';

export type AchievementId = 'firstWin' | 'monopolist' | 'fogWalker' | 'comeback' | 'jackpot' | 'hatTrick';

export const ACHIEVEMENTS: Record<AchievementId, { name: string; how: string }> = {
  firstWin: { name: 'First Win', how: 'Win a game' },
  monopolist: { name: 'Monopolist', how: 'Take 8 or more cards with one Monopoly' },
  fogWalker: { name: 'Fog Walker', how: 'Uncover 5 fogged tiles in one game' },
  comeback: { name: 'Comeback', how: 'Win from last place at the halfway mark' },
  jackpot: { name: 'Jackpot', how: 'Get 8 or more cards from one roll' },
  hatTrick: { name: 'Hat Trick', how: 'Win 3 games in a row' },
};

export interface PlayRecord {
  games: number;
  wins: number;
  streak: number;
  bestPoints: number;
  maps: Partial<Record<MapId, number>>;
  achievements: Partial<Record<AchievementId, number>>;
  /** Games already counted, so a reload of the results doesn't count one twice. */
  seen: string[];
}

const empty = (): PlayRecord => ({ games: 0, wins: 0, streak: 0, bestPoints: 0, maps: {}, achievements: {}, seen: [] });

export function loadRecord(): PlayRecord {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty(), ...JSON.parse(raw) } : empty();
  } catch {
    return empty();
  }
}

function save(r: PlayRecord) {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // Private mode or full storage: the record just isn't kept.
  }
}

export function favouriteMap(r: PlayRecord): MapId | null {
  const top = Object.entries(r.maps).sort((a, b) => b[1] - a[1])[0];
  return top ? (top[0] as MapId) : null;
}

/** Were you last (or tied last) at the halfway turn of a game you won? */
function cameBack(v: GameView, frames: ReplayFrame[]): boolean {
  if (v.winner !== v.you || !frames.length) return false;
  const half = frames.find((f) => f.turn >= Math.ceil(v.turnNumber / 2));
  if (!half) return false;
  const mine = half.points[v.you] ?? 0;
  return v.players.length > 1 && v.players.every((p) => p.id === v.you || (half.points[p.id] ?? 0) > mine);
}

/** A game's own key: the room code plus when it started. */
export const gameKey = (room: string, v: GameView) => `${room}:${v.stats?.startedAt ?? v.log[0]?.t ?? 0}`;

/**
 * Counts a finished game in your record (once), and checks achievements. Call it again when the
 * replay frames arrive: that only adds Comeback. Returns achievements unlocked just now.
 */
export function recordGame(room: string, v: GameView, frames: ReplayFrame[] | null): AchievementId[] {
  if (v.phase !== 'ended' || !v.winner || !v.players.some((p) => p.id === v.you)) return [];
  const r = loadRecord();
  const key = gameKey(room, v);
  const won = v.winner === v.you;
  const fresh: AchievementId[] = [];
  const unlock = (id: AchievementId, when: boolean) => {
    if (when && !r.achievements[id]) {
      r.achievements[id] = Date.now();
      fresh.push(id);
    }
  };
  if (!r.seen.includes(key)) {
    r.seen = [...r.seen, key].slice(-100);
    r.games++;
    if (won) r.wins++;
    r.streak = won ? r.streak + 1 : 0;
    r.bestPoints = Math.max(r.bestPoints, v.points[v.you] ?? 0);
    const map = v.board.mapId;
    if (map !== 'custom') r.maps[map] = (r.maps[map] ?? 0) + 1;
    const st = v.stats?.players[v.you];
    unlock('firstWin', won);
    unlock('hatTrick', r.streak >= 3);
    unlock('monopolist', (st?.monopolyBest ?? 0) >= 8);
    unlock('fogWalker', (st?.uncovered ?? 0) >= 5);
    unlock('jackpot', (st?.bestRoll ?? 0) >= 8);
  }
  if (frames) unlock('comeback', cameBack(v, frames));
  save(r);
  return fresh;
}

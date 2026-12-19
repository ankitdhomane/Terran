import type { GameView } from '@shared/engine';
import type { Player } from '@shared/types';
import type { Mode } from './types';

/** The one-line hint above the board: what you should do now, or who everyone is waiting for. */
export function turnPrompt(v: GameView, me: Player, mode: Mode): string {
  const current = v.players[v.current];
  const myTurn = current.id === v.you;
  const nameOf = (id: string) => v.players.find((p) => p.id === id)?.name ?? '?';
  if (v.phase === 'ended') return `${nameOf(v.winner!)} wins!`;
  if (v.phase === 'setup')
    return myTurn
      ? `Tap a bubble to place your ${v.setupStep?.round === 1 ? 'second' : 'first'} ${v.setupStep?.expect === 'village' ? 'Village' : 'Road'}`
      : `${current.name} is placing a ${v.setupStep?.expect === 'village' ? 'Village' : 'Road'}`;
  if (v.phase === 'roll') return myTurn ? 'Your turn: roll the dice' : `${current.name} is about to roll`;
  if (v.phase === 'discard')
    return v.pendingDiscards[me.id] ? `Rolled a 7: discard ${v.pendingDiscards[me.id]} cards` : 'Waiting for players to discard';
  if (v.phase === 'moveRaider') return myTurn ? 'Tap a tile to move the Raider' : `${current.name} is moving the Raider`;
  if (v.phase === 'steal') return myTurn ? 'Pick someone to steal from' : `${current.name} is stealing`;
  if (v.phase === 'roadBuilding') return myTurn ? `Place ${v.freeRoads} free Road${v.freeRoads > 1 ? 's' : ''}` : `${current.name} is building roads`;
  if (v.phase === 'extraBuild') {
    const who = v.players[v.extraBuilder!];
    return who.id === me.id ? 'Special build phase: build or buy a Fortune card, then tap Done' : `${who.name} is in the special build phase`;
  }
  if (mode) return `Tap a bubble to build a ${mode === 'road' ? 'Road' : mode === 'village' ? 'Village' : 'Town'}`;
  return myTurn ? 'Trade, build, or end your turn' : `${current.name}'s turn`;
}

import type { GameView } from '@shared/engine';
import { GUILD_NAMES } from '@shared/frontier';
import type { Player } from '@shared/types';
import type { Mode } from './types';

/** The one-line hint above the board: what you should do now, or who everyone is waiting for. */
export function turnPrompt(v: GameView, me: Player, mode: Mode): string {
  const current = v.players[v.current];
  const myTurn = current.id === v.you;
  const nameOf = (id: string) => v.players.find((p) => p.id === id)?.name ?? '?';
  if (v.phase === 'ended') return `${nameOf(v.winner!)} wins!`;
  // Frontier: the second opening placement is a Town.
  const piece = v.frontier && v.setupStep?.round === 1 ? 'Town' : 'Village';
  const owed = v.frontier?.pendingCapital;
  if (owed) return owed.player === me.id ? `Pick a Town for your ${GUILD_NAMES[owed.guild]} Capital` : `${nameOf(owed.player)} is picking a Town for a Capital`;
  if (v.phase === 'raidLoss')
    return v.frontier?.pendingLoss.includes(me.id) ? 'The raiders won: tap the Town you will lose' : 'Waiting for players to give up a Town';
  if (v.phase === 'pushRelocate')
    return v.frontier?.displaced?.owner === me.id ? 'Your warden was pushed: tap where it goes' : `Waiting for ${nameOf(v.frontier!.displaced!.owner)} to move a warden`;
  if (v.phase === 'cardPick')
    return v.frontier?.cardPick?.by === me.id ? 'Pick the cards to take' : `${nameOf(v.frontier!.cardPick!.by)} is looking at ${nameOf(v.frontier!.cardPick!.victim)}'s cards`;
  if (v.phase === 'cardChoice') {
    const ch = v.frontier!.cardChoice!;
    const who = ch.queue[0];
    if (who !== me.id) return ch.kind === 'deck' ? `${nameOf(who)} is picking a Guild deck` : `Waiting for ${nameOf(who)} to answer ${nameOf(ch.by)}'s card`;
    const MINE: Record<typeof ch.kind, string> = {
      exchange: `Exchange: pick a good to give ${nameOf(ch.by)}`,
      feast: `Feast: pick the cards to give ${nameOf(ch.by)}`,
      unrest: 'Unrest: pick the cards to discard',
      defector: `Defector: tap the warden you give up to ${nameOf(ch.by)}`,
      defectorPlace: 'Tap where your new warden goes, or skip',
      deck: 'Pick the Guild deck you draw from',
    };
    return MINE[ch.kind];
  }
  if (v.phase === 'setup')
    return myTurn
      ? `Tap a bubble to place your ${v.setupStep?.round === 1 ? 'second' : 'first'} ${v.setupStep?.expect === 'village' ? piece : 'Road'}`
      : `${current.name} is placing a ${v.setupStep?.expect === 'village' ? piece : 'Road'}`;
  if (v.phase === 'roll') return myTurn ? 'Your turn: tap the dice to roll' : `${current.name} is about to roll`;
  if (v.phase === 'discard')
    return v.pendingDiscards[me.id] ? `Rolled a 7: discard ${v.pendingDiscards[me.id]} cards` : 'Waiting for players to discard';
  if (v.phase === 'moveRaider') return myTurn ? 'Tap a tile to move the Raider' : `${current.name} is moving the Raider`;
  if (v.phase === 'steal') return myTurn ? 'Pick someone to steal from' : `${current.name} is stealing`;
  if (v.phase === 'roadBuilding') return myTurn ? `Place ${v.freeRoads} free Road${v.freeRoads > 1 ? 's' : ''}` : `${current.name} is building roads`;
  if (v.phase === 'extraBuild') {
    const who = v.players[v.extraBuilder!];
    return who.id === me.id ? `Special build phase: build${v.frontier ? '' : ' or buy a Fortune card'}, then tap Done` : `${who.name} is in the special build phase`;
  }
  const MODE_TEXT: Record<NonNullable<Mode>, string> = {
    road: 'Tap a bubble to build a Road',
    village: 'Tap a bubble to build a Village',
    town: 'Tap a bubble to build a Town',
    warden: 'Tap a bubble on your roads to place a Scout',
    rampart: 'Tap one of your Towns to build a Rampart',
    moveWarden: 'Tap where your warden moves',
    pushWarden: 'Tap the rival warden to push',
  };
  if (mode) return MODE_TEXT[mode];
  return myTurn ? 'Trade, build, or end your turn' : `${current.name}'s turn`;
}

// A simple bot player, handy for testing and for filling seats in a test game.
// Usage: npx tsx scripts/bot.ts <ROOM CODE> [name] [server url]
import { io } from 'socket.io-client';
import { applyAction, legalRaiderTiles, legalRoadSpots, legalVillageSpots, type GameView } from '../src/shared/engine';
import type { GameUpdate } from '../src/shared/protocol';
import { RESOURCES, countTotal, emptyCounts, type Action, type GameState } from '../src/shared/types';

const [code, name = 'Bot', url = 'http://localhost:3000'] = process.argv.slice(2);
const id = `bot-${name}-${Math.random().toString(36).slice(2, 8)}`;
const socket = io(url);
let latest: GameUpdate | null = null;
let scheduled = false;

socket.on('connect', () =>
  socket.emit('joinRoom', { code, playerId: id, name }, (r: { ok: boolean; error?: string }) => console.log(name, 'join', r)),
);

socket.on('game', (u: GameUpdate | null) => {
  latest = u;
  if (!u || scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    if (!latest) return;
    const a = choose(latest.view);
    if (a) socket.emit('action', a, (r: { ok: boolean; error?: string }) => !r.ok && console.log(name, a.type, r.error));
  }, 400);
});

function choose(v: GameView): Action | null {
  const s = v as unknown as GameState;
  const me = v.players.find((p) => p.id === v.you)!;
  const mine = v.players[v.current].id === me.id;
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  if (v.phase === 'discard' && v.pendingDiscards[me.id]) {
    const cards = emptyCounts();
    let need = v.pendingDiscards[me.id];
    for (const r of RESOURCES) while (need > 0 && cards[r] < me.hand[r]) (cards[r]++, need--);
    return { type: 'discard', cards };
  }
  const offer = v.phase === 'main' ? v.trades.find((t) => t.from !== me.id && !t.responses[me.id] && (!t.to || t.to.includes(me.id))) : undefined;
  if (offer) return { type: 'respondTrade', trade: offer.id, response: RESOURCES.every((r) => me.hand[r] >= offer.get[r]) ? 'accept' : 'reject' };
  if (v.phase === 'extraBuild' && v.players[v.extraBuilder!].id === me.id) return { type: 'passExtraBuild' };
  if (!mine) return null;
  switch (v.phase) {
    case 'setup':
      return v.setupStep!.expect === 'village'
        ? { type: 'placeVillage', vertex: pick(legalVillageSpots(s, me.id)) }
        : { type: 'placeRoad', edge: pick(legalRoadSpots(s, me.id)) };
    case 'roll':
      return { type: 'rollDice' };
    case 'moveRaider':
      return { type: 'moveRaider', tile: pick(legalRaiderTiles(s)) };
    case 'steal':
      return { type: 'steal', victim: pick(v.stealCandidates) };
    case 'roadBuilding':
      return { type: 'buildRoad', edge: pick(legalRoadSpots(s, me.id)) };
    case 'main': {
      if (countTotal(me.hand) >= 2) {
        const tries: Action[] = [
          { type: 'buildTown', vertex: Number(Object.keys(v.buildings).find((k) => v.buildings[+k].owner === me.id && v.buildings[+k].kind === 'village')) },
          { type: 'buildVillage', vertex: legalVillageSpots(s, me.id)[0] },
          { type: 'buildRoad', edge: pick(legalRoadSpots(s, me.id)) },
          { type: 'buyFortune' },
        ];
        for (const a of tries) {
          try {
            // Check legality locally against a copy that has our real hand.
            applyAction({ ...structuredClone(s), rng: 1, fortuneDeck: Array(v.fortuneDeckCount).fill('guard'), diceDeck: [], bank: v.bank ?? emptyCounts() }, me.id, a);
            return a;
          } catch {
            /* try the next one */
          }
        }
      }
      return { type: 'endTurn' };
    }
    default:
      return null;
  }
}

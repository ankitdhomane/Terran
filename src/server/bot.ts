// Computer players. They run on the server, so a host can fill empty seats from the lobby.
// The strategy is simple on purpose: good enough to test and practise against.

import { FLAG_PHASES, applyAction, bankRate, legalRaiderTiles, legalRoadSpots, legalTownSpots, legalVillageSpots, specialBuildOn } from '../shared/engine';
import {
  defaultFrontierAction,
  guildBlocker,
  isFrontier,
  promoteBlocker,
  rampartSpots,
  wardenCount,
  wardenSpots,
  wardensOf,
} from '../shared/frontier';
import {
  COSTS,
  FRONTIER_COSTS,
  GOODS,
  GUILDS,
  GUILD_GOOD,
  RESOURCES,
  countTotal,
  emptyCounts,
  emptyGoods,
  type Action,
  type GameState,
  type Player,
  type ResourceCounts,
} from '../shared/types';

const BOT_NAMES = ['Aria', 'Bram', 'Cleo', 'Dax', 'Esme', 'Finn', 'Greta', 'Hugo', 'Iris', 'Jules', 'Kira', 'Leo'];

export function botName(taken: string[]) {
  const free = BOT_NAMES.filter((n) => !taken.includes(`${n} (bot)`));
  const name = free.length ? free[Math.floor(Math.random() * free.length)] : `Bot ${taken.length + 1}`;
  return `${name} (bot)`;
}

const pips = (n: number | null) => (n === null ? 0 : 6 - Math.abs(7 - n));
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function vertexValue(s: GameState, v: number) {
  const vx = s.board.vertices[v];
  const kinds = new Set<string>();
  let total = 0;
  for (const t of vx.tiles) {
    const tile = s.board.tiles[t];
    if (t === s.raiderTile) continue;
    total += pips(tile.number);
    if (tile.number !== null) kinds.add(tile.terrain);
  }
  return total + kinds.size * 1.5 + (vx.harbor !== null ? 1 : 0) + Math.random() * 0.5;
}

const best = (s: GameState, spots: number[]) => spots.reduce((a, b) => (vertexValue(s, b) > vertexValue(s, a) ? b : a));

function affords(p: Player, cost: Partial<ResourceCounts>) {
  return RESOURCES.every((r) => p.hand[r] >= (cost[r] ?? 0));
}

/** Is the action legal right now? */
function legal(s: GameState, id: string, a: Action) {
  try {
    applyAction(s, id, a);
    return true;
  } catch {
    return false;
  }
}

/** A road that heads towards the best open village spot, or any road. */
function roadTowardsGoodSpot(s: GameState, id: string): number | null {
  const roads = legalRoadSpots(s, id);
  if (!roads.length) return null;
  let bestEdge = roads[0];
  let bestScore = -1;
  for (const e of roads) {
    const edge = s.board.edges[e];
    const score = Math.max(...[edge.a, edge.b].map((v) => (s.buildings[v] ? 0 : vertexValue(s, v))));
    if (score > bestScore) (bestScore = score), (bestEdge = e);
  }
  return bestEdge;
}

/** One bank trade that moves the bot closer to a village or a town. */
function usefulBankTrade(s: GameState, me: Player): Action | null {
  const goals = [COSTS.town, COSTS.village];
  for (const goal of goals) {
    const missing = RESOURCES.filter((r) => me.hand[r] < (goal[r] ?? 0));
    if (missing.length !== 1) continue;
    const get = missing[0];
    for (const give of RESOURCES) {
      if (give === get) continue;
      const spare = me.hand[give] - (goal[give] ?? 0);
      if (spare >= bankRate(s, me.id, give) && s.bank[get] > 0) return { type: 'bankTrade', give, get };
    }
  }
  return null;
}

/** What the bot with this id wants to do now, or null if it has nothing to do. */
export function botAction(s: GameState, id: string): Action | null {
  const me = s.players.find((p) => p.id === id);
  if (!me) return null;
  const mine = s.players[s.current].id === id;

  if (s.phase === 'discard' && s.pendingDiscards[id]) {
    // Throw away whatever it holds most of, goods included.
    const cards = emptyCounts();
    const goods = emptyGoods();
    for (let need = s.pendingDiscards[id]; need > 0; need--) {
      const r = RESOURCES.reduce((a, b) => (me.hand[b] - cards[b] > me.hand[a] - cards[a] ? b : a));
      const g = GOODS.reduce((a, b) => ((me.frontier?.goods[b] ?? 0) - goods[b] > (me.frontier?.goods[a] ?? 0) - goods[a] ? b : a));
      if ((me.frontier?.goods[g] ?? 0) - goods[g] > me.hand[r] - cards[r]) goods[g]++;
      else cards[r]++;
    }
    return me.frontier ? { type: 'discard', cards, goods } : { type: 'discard', cards };
  }

  const frontierChoice = defaultFrontierAction(s, id);
  if (frontierChoice) return frontierChoice;

  const unanswered = s.phase === 'main' ? s.trades.find((t) => t.from !== id && !t.responses[id] && (!t.to || t.to.includes(id))) : undefined;
  if (unanswered) {
    const t = unanswered;
    const fair = countTotal(t.give) >= countTotal(t.get);
    return { type: 'respondTrade', trade: t.id, response: affords(me, t.get) && fair && Math.random() < 0.7 ? 'accept' : 'reject' };
  }

  // Raise the flag for the special build phase when there is something worth building.
  if (!mine && specialBuildOn(s) && FLAG_PHASES.includes(s.phase) && !(s.buildRequests ?? []).includes(id)) {
    const worth =
      (affords(me, COSTS.town) && legalTownSpots(s, id).length > 0) ||
      (affords(me, COSTS.village) && legalVillageSpots(s, id).length > 0) ||
      (affords(me, COSTS.fortune) && s.fortuneDeck.length > 0);
    if (worth) return { type: 'requestExtraBuild', on: true };
  }

  const buildWindow = (s.phase === 'main' && mine) || (s.phase === 'extraBuild' && s.players[s.extraBuilder!].id === id);
  if (s.phase === 'extraBuild' && !buildWindow) return null;
  if (!mine && !buildWindow) return null;

  switch (s.phase) {
    case 'setup':
      if (s.setupStep!.expect === 'village') return { type: 'placeVillage', vertex: best(s, legalVillageSpots(s, id)) };
      return { type: 'placeRoad', edge: roadTowardsGoodSpot(s, id) ?? pick(legalRoadSpots(s, id)) };
    case 'roll':
      return { type: 'rollDice' };
    case 'moveRaider': {
      const tiles = legalRaiderTiles(s);
      const score = (t: number) => {
        let v = 0;
        for (const vx of s.board.tiles[t].vertices) {
          const b = s.buildings[vx];
          if (!b) continue;
          v += (b.owner === id ? -10 : 1) * (b.kind === 'town' ? 2 : 1) * pips(s.board.tiles[t].number);
        }
        return v + Math.random();
      };
      return { type: 'moveRaider', tile: tiles.reduce((a, b) => (score(b) > score(a) ? b : a)) };
    }
    case 'steal': {
      const hand = (pid: string) => countTotal(s.players.find((p) => p.id === pid)!.hand);
      return { type: 'steal', victim: s.stealCandidates.reduce((a, b) => (hand(b) > hand(a) ? b : a)) };
    }
    case 'roadBuilding':
      return { type: 'buildRoad', edge: roadTowardsGoodSpot(s, id) ?? pick(legalRoadSpots(s, id)) };
    case 'main':
    case 'extraBuild': {
      const tries: (Action | null)[] = [];
      if (s.phase === 'main' && me.fortunes.includes('guard') && !s.fortunePlayedThisTurn) tries.push({ type: 'playGuard' });
      if (affords(me, COSTS.town)) {
        const towns = legalTownSpots(s, id);
        if (towns.length) tries.push({ type: 'buildTown', vertex: best(s, towns) });
      }
      const villages = legalVillageSpots(s, id);
      if (affords(me, COSTS.village) && villages.length) tries.push({ type: 'buildVillage', vertex: best(s, villages) });
      if (s.phase === 'main') tries.push(usefulBankTrade(s, me));
      // Only lay roads when there is nowhere to build a village yet.
      if (affords(me, COSTS.road) && !villages.length && me.roadsLeft > 0) tries.push(roadTowardsGoodSpot(s, id) === null ? null : { type: 'buildRoad', edge: roadTowardsGoodSpot(s, id)! });
      if (affords(me, COSTS.fortune) && !affords(me, COSTS.village) && Math.random() < 0.5) tries.push({ type: 'buyFortune' });
      if (isFrontier(s)) tries.push(...frontierTries(s, me));
      for (const a of tries) if (a && legal(s, id, a)) return a;
      if (s.trades.some((t) => t.from === id)) return { type: 'cancelTrade' };
      return s.phase === 'main' ? { type: 'endTurn' } : { type: 'passExtraBuild' };
    }
    default:
      return null;
  }
}

/** Frontier moves, best first: guard the island when the fleet is close, then climb the guilds. */
function frontierTries(s: GameState, me: Player): Action[] {
  const f = s.frontier!;
  const out: Action[] = [];
  const near = f.fleetLength - f.fleet;
  const mine = wardensOf(s, me.id);
  // Stand the wardens up while the fleet is a few rolls away, and add one more if there is room.
  if (near <= 3) for (const [v, w] of mine) if (!w.active && affords(me, FRONTIER_COSTS.activate)) out.push({ type: 'activateWarden', vertex: v });
  if (near <= 4 && mine.length < 3 && wardenCount(s, me.id, 1) < 2 && affords(me, FRONTIER_COSTS.warden)) {
    const spots = wardenSpots(s, me.id);
    if (spots.length) out.push({ type: 'buildWarden', vertex: spots[0] });
  }
  // Spend goods on the guild it holds the most goods for.
  const guilds = [...GUILDS].sort((a, b) => me.frontier!.goods[GUILD_GOOD[b]] - me.frontier!.goods[GUILD_GOOD[a]]);
  for (const g of guilds) if (!guildBlocker(s, me.id, g)) out.push({ type: 'buyGuildLevel', guild: g });
  if (countTotal(me.hand) > s.settings.discardLimit - 1 && affords(me, FRONTIER_COSTS.rampart)) {
    const spots = rampartSpots(s, me.id);
    if (spots.length) out.push({ type: 'buildRampart', vertex: spots[0] });
  }
  if (affords(me, { wool: 2, ore: 2 })) for (const [v] of mine) if (!promoteBlocker(s, me.id, v)) out.push({ type: 'promoteWarden', vertex: v });
  return out;
}

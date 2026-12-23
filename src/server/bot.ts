// Computer players. They run on the server, so a host can fill empty seats from the lobby.
// Three levels (Ankit's ask): Easy plays loosely, Normal plays every card and trades with people,
// Hard also goes after the leader and won't hand them the cards they need. Bots only use what a
// person at the table could see, except their own hand.

import { FLAG_PHASES, applyAction, bankRate, fogAtRoad, legalRaiderTiles, legalRoadSpots, legalTownSpots, legalVillageSpots, specialBuildOn } from '../shared/engine';
import {
  defaultFrontierAction,
  bestCapitalSpot,
  earnsCapital,
  guildBlocker,
  isFrontier,
  promoteBlocker,
  rampartSpots,
  wardenCount,
  wardenSpots,
  wardensOf,
  publicPoints,
  canAct,
  canChase,
  pushTargets,
  robberLocked,
} from '../shared/frontier';
import {
  cardBlocker,
  cardsOf,
  cheapestCard,
  defaultPick,
  defaultAnswer,
  defectorWarden,
  schemeTargets,
  traderTiles,
} from '../shared/guildCards';
import {
  COSTS,
  FRONTIER_COSTS,
  GOODS,
  GUILDS,
  GUILD_GOOD,
  RESOURCES,
  TERRAIN_RESOURCE,
  countTotal,
  countGoods,
  type GoodsCounts,
  emptyCounts,
  emptyGoods,
  type Action,
  type GameState,
  type Player,
  type Resource,
  type ResourceCounts,
} from '../shared/types';
import type { BotLevel } from '../shared/protocol';

const BOT_NAMES = ['Aria', 'Bram', 'Cleo', 'Dax', 'Esme', 'Finn', 'Greta', 'Hugo', 'Iris', 'Jules', 'Kira', 'Leo'];

export function botName(taken: string[]) {
  const free = BOT_NAMES.filter((n) => !taken.includes(`${n} (bot)`));
  const name = free.length ? free[Math.floor(Math.random() * free.length)] : `Bot ${taken.length + 1}`;
  return `${name} (bot)`;
}

const pips = (n: number | null) => (n === null ? 0 : 6 - Math.abs(7 - n));
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** How much the bot wants a spot. Easy bots judge it roughly; Hard bots also weigh how rare each resource is. */
let noise = 0.5;
let scarce: Record<string, number> | null = null;
function vertexValue(s: GameState, v: number) {
  const vx = s.board.vertices[v];
  const kinds = new Set<string>();
  let total = 0;
  for (const t of vx.tiles) {
    const tile = s.board.tiles[t];
    if (t === s.raiderTile) continue;
    // Bots play fair: a tile in fog is an unknown, worth a little for what it might be.
    if (s.fog?.includes(t)) {
      total += 2;
      continue;
    }
    total += pips(tile.number) * (tile.terrain === 'gold' ? 1.5 : 1) * (scarce?.[tile.terrain] ?? 1);
    if (tile.number !== null) kinds.add(tile.terrain);
  }
  return total + kinds.size * 1.5 + (vx.harbor !== null ? 1 : 0) + Math.random() * noise;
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
    const score =
      Math.max(...[edge.a, edge.b].map((v) => (s.buildings[v] ? 0 : vertexValue(s, v)))) +
      fogAtRoad(s, e).length * 2; // exploring pays a card
    if (score > bestScore) (bestScore = score), (bestEdge = e);
  }
  return bestEdge;
}

/** The resources a player's Villages and Towns can roll. Gold gives any card, but too few to count on. */
function produces(s: GameState, id: string): Set<Resource> {
  const out = new Set<Resource>();
  for (const [v, b] of Object.entries(s.buildings)) {
    if (b.owner !== id) continue;
    for (const t of s.board.vertices[Number(v)].tiles) {
      const r = TERRAIN_RESOURCE[s.board.tiles[t].terrain];
      if (r && !s.fog?.includes(t)) out.add(r);
    }
  }
  return out;
}

/** One bank trade that moves the bot closer to a village, a town, or a road when it has nowhere to build. */
function usefulBankTrade(s: GameState, me: Player): Action | null {
  const missingOf = (goal: Partial<ResourceCounts>) => RESOURCES.filter((r) => me.hand[r] < (goal[r] ?? 0));
  const tradeFor = (goal: Partial<ResourceCounts>, get: Resource): Action | null => {
    if (s.bank[get] <= 0) return null;
    for (const give of RESOURCES) {
      if (give === get) continue;
      const spare = me.hand[give] - (goal[give] ?? 0);
      if (spare >= bankRate(s, me.id, give)) return { type: 'bankTrade', give, get };
    }
    return null;
  };
  for (const goal of [COSTS.town, COSTS.village]) {
    const missing = missingOf(goal);
    const trade = missing.length === 1 ? tradeFor(goal, missing[0]) : null;
    if (trade) return trade;
  }
  // Some cards will never come from the dice: on Mistwood everyone starts with only timber. Trade for
  // those one at a time, for whatever the bot can build that needs the fewest more cards.
  const goals: Partial<ResourceCounts>[] = [];
  if (legalVillageSpots(s, me.id).length) goals.push(COSTS.village);
  else if (me.villagesLeft > 0 && legalRoadSpots(s, me.id).length) goals.push(COSTS.road);
  if (legalTownSpots(s, me.id).length) goals.push(COSTS.town);
  const short = (goal: Partial<ResourceCounts>) => missingOf(goal).reduce((n, r) => n + (goal[r] ?? 0) - me.hand[r], 0);
  const rolls = produces(s, me.id);
  for (const goal of goals.sort((a, b) => short(a) - short(b)))
    for (const get of missingOf(goal)) {
      const trade = rolls.has(get) ? null : tradeFor(goal, get);
      if (trade) return trade;
    }
  return null;
}

/** Rarer resources on this board are worth more to a Hard bot (in view only, so fog stays a secret). */
function scarcity(s: GameState): Record<string, number> {
  const supply: Record<string, number> = {};
  for (const t of s.board.tiles) {
    if (s.fog?.includes(t.id) || !TERRAIN_RESOURCE[t.terrain]) continue;
    supply[t.terrain] = (supply[t.terrain] ?? 0) + pips(t.number);
  }
  const values = Object.values(supply);
  const avg = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(supply)) out[k] = Math.min(1.4, Math.max(0.8, Math.sqrt(avg / Math.max(1, v))));
  return out;
}

/** The player closest to winning, by the points everyone can see. */
function leaderOf(s: GameState, notMe: string) {
  const others = s.players.filter((p) => p.id !== notMe);
  return others.reduce((a, b) => (publicPoints(s, b.id) > publicPoints(s, a.id) ? b : a));
}

/** Cards the bot is short of for its next Town, Village or road, most wanted first. */
function missingFor(me: Player): Resource[] {
  const out: Resource[] = [];
  for (const goal of [COSTS.town, COSTS.village, COSTS.road, COSTS.fortune])
    for (const r of RESOURCES) for (let n = me.hand[r] + out.filter((x) => x === r).length; n < (goal[r] ?? 0); n++) out.push(r);
  return out;
}

/** Offers made this turn, so a bot asks the table once per turn rather than over and over. */
const offered = new Map<string, number>();
function offeredKey(s: GameState, id: string) {
  return `${id}|${s.turnNumber}|${s.board.mapId}|${s.players.length}`;
}

/**
 * A 1-for-1 offer to the whole table when one card is all that stands between the bot and a
 * Village or Town, paid with a card it doesn't need for that build.
 */
function tradeOffer(s: GameState, me: Player, level: BotLevel): Action | null {
  if (level === 'easy' || s.phase !== 'main' || s.trades.some((t) => t.from === me.id)) return null;
  const key = offeredKey(s, me.id);
  if ((offered.get(key) ?? 0) >= (level === 'hard' ? 2 : 1)) return null;
  for (const goal of [COSTS.town, COSTS.village]) {
    const missing = RESOURCES.filter((r) => me.hand[r] < (goal[r] ?? 0));
    const short = missing.reduce((n, r) => n + (goal[r] ?? 0) - me.hand[r], 0);
    if (short !== 1) continue;
    const spare = RESOURCES.filter((r) => me.hand[r] > (goal[r] ?? 0)).sort((a, b) => me.hand[b] - me.hand[a]);
    if (!spare.length) continue;
    const give = emptyCounts();
    const get = emptyCounts();
    give[spare[0]] = 1;
    get[missing[0]] = 1;
    if (offered.size > 5000) offered.clear();
    offered.set(key, (offered.get(key) ?? 0) + 1);
    return { type: 'offerTrade', give, get, to: null };
  }
  return null;
}

/** The bot's own open offer: confirm with whoever said yes, or wait while answers are still out. */
function followUpOffer(s: GameState, id: string, level: BotLevel): Action | 'wait' | null {
  const t = s.trades.find((x) => x.from === id);
  if (!t) return null;
  const yes = Object.entries(t.responses).filter(([, r]) => r === 'accept').map(([pid]) => pid);
  if (yes.length) {
    // Hard bots pick the partner furthest from winning.
    const partner = level === 'hard' ? yes.reduce((a, b) => (publicPoints(s, b) < publicPoints(s, a) ? b : a)) : yes[0];
    return { type: 'confirmTrade', trade: t.id, with: partner };
  }
  const asked = (t.to ?? s.players.map((p) => p.id)).filter((pid) => pid !== id);
  return asked.some((pid) => !t.responses[pid]) ? 'wait' : null;
}

/** True while the bot is waiting for people to answer its trade offer. */
export function botWaiting(s: GameState, id: string, level: BotLevel = 'normal') {
  return s.phase === 'main' && s.players[s.current].id === id && followUpOffer(s, id, level) === 'wait';
}

/** Fortune cards worth playing now: Road Builder, 2 cards of choice and Monopoly (Normal and Hard). */
function fortuneTries(s: GameState, me: Player, level: BotLevel): Action[] {
  if (level === 'easy' || s.fortunePlayedThisTurn) return [];
  const out: Action[] = [];
  const has = (f: string) => me.fortunes.includes(f as never);
  const want = missingFor(me);
  if (has('windfall')) {
    const picks = [...want.filter((r) => s.bank[r] > 0), ...RESOURCES.filter((r) => s.bank[r] > 1)];
    if (picks.length >= 2) out.push({ type: 'playWindfall', resources: [picks[0], picks[1] === picks[0] && s.bank[picks[0]] < 2 ? picks.find((r) => r !== picks[0])! : picks[1]] });
  }
  if (has('monopoly')) {
    // What the others hold is hidden, so guess from what their buildings produce.
    const guess = (r: Resource) => {
      let n = 0;
      for (const t of s.board.tiles) {
        if (TERRAIN_RESOURCE[t.terrain] !== r || s.fog?.includes(t.id) || t.id === s.raiderTile) continue;
        for (const v of t.vertices) {
          const b = s.buildings[v];
          if (b && b.owner !== me.id) n += pips(t.number) * (b.kind === 'town' ? 2 : 1);
        }
      }
      return n + (want.includes(r) ? 6 : 0);
    };
    const r = RESOURCES.reduce((a, b) => (guess(b) > guess(a) ? b : a));
    if (level === 'hard' ? guess(r) >= 18 : guess(r) >= 12) out.push({ type: 'playMonopoly', resource: r });
  }
  if (has('roadBuilder') && me.roadsLeft > 0 && !legalVillageSpots(s, me.id).length && legalRoadSpots(s, me.id).length) out.push({ type: 'playRoadBuilder' });
  return out;
}

/** Frontier wardens: chase the Robber off the bot's own tiles, and push weaker rival wardens away. */
function wardenTries(s: GameState, me: Player, level: BotLevel): Action[] {
  if (level === 'easy' || !isFrontier(s)) return [];
  const out: Action[] = [];
  const mine = wardensOf(s, me.id).filter(([, w]) => canAct(s, w));
  const robberHurtsMe = s.board.tiles[s.raiderTile]?.vertices.some((v) => s.buildings[v]?.owner === me.id);
  if (robberHurtsMe && !robberLocked(s)) {
    // Chasing leaves the warden resting, so not when the fleet is about to land.
    const fleetNear = s.frontier!.fleetLength - s.frontier!.fleet <= 2;
    if (!fleetNear) for (const [v] of mine) if (canChase(s, v)) out.push({ type: 'chaseRobber', vertex: v });
  }
  for (const [v] of mine) for (const target of pushTargets(s, me.id, v)) out.push({ type: 'pushWarden', from: v, target });
  return out;
}

/** What the bot with this id wants to do now, or null if it has nothing to do. */
export function botAction(s: GameState, id: string, level: BotLevel = 'normal'): Action | null {
  const me = s.players.find((p) => p.id === id);
  if (!me) return null;
  const mine = s.players[s.current].id === id;
  noise = level === 'easy' ? 6 : 0.5;
  scarce = level === 'hard' && !isFrontier(s) ? scarcity(s) : null;

  if (s.phase !== 'ended' && s.pendingGold?.[id]) {
    // Gold: take what a Village or Town is missing, else what the bank has most of.
    const wants = [COSTS.town, COSTS.village, COSTS.road].flatMap((c) => RESOURCES.filter((r) => me.hand[r] < (c[r] ?? 0)));
    const r = wants.find((x) => s.bank[x] > 0) ?? RESOURCES.reduce((a, b) => (s.bank[b] > s.bank[a] ? b : a));
    return { type: 'takeGold', resource: r };
  }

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
  if (isFrontier(s)) {
    const f = s.frontier!;
    if (s.phase === 'cardPick' && f.cardPick?.by === id) return { type: 'pickCards', take: defaultPick(s) };
    if (s.phase === 'cardChoice' && f.cardChoice?.queue[0] === id) return defaultAnswer(s);
    if (f.pendingCardDiscard?.includes(id)) return { type: 'discardGuildCard', card: cheapestCard(cardsOf(me)) };
  }

  const unanswered = s.phase === 'main' ? s.trades.find((t) => t.from !== id && !t.responses[id] && (!t.to || t.to.includes(id))) : undefined;
  if (unanswered) {
    const t = unanswered;
    const goods = (g?: GoodsCounts) => (g ? countGoods(g) : 0);
    const gives = countTotal(t.give) + 2 * goods(t.giveGoods);
    const asks = countTotal(t.get) + 2 * goods(t.getGoods);
    const hasGoods = !t.getGoods || GOODS.every((g) => (me.frontier?.goods[g] ?? 0) >= t.getGoods![g]);
    const can = affords(me, t.get) && hasGoods;
    let yes: boolean;
    if (level === 'easy') yes = can && gives + 1 >= asks && Math.random() < 0.8;
    else {
      // Normal and Hard: fair deals that bring in a card they need, or at least don't cost one they need.
      const need = missingFor(me);
      const helps = RESOURCES.some((r) => t.give[r] > 0 && need.includes(r));
      const hurts = RESOURCES.some((r) => t.get[r] > 0 && need.includes(r));
      yes = can && gives >= asks && (helps || !hurts) && Math.random() < (helps ? 0.9 : 0.6);
      // Hard bots won't feed a player who is about to win.
      if (level === 'hard' && publicPoints(s, t.from) >= s.settings.pointsToWin - 2) yes = false;
    }
    return { type: 'respondTrade', trade: t.id, response: yes ? 'accept' : 'reject' };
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
    case 'roll': {
      const foresight = isFrontier(s) && cardsOf(me).includes('foresight') ? foresightDice(s, id) : null;
      return foresight ? { type: 'playGuildCard', card: 'foresight', dice: foresight } : { type: 'rollDice' };
    }
    case 'moveRaider': {
      const tiles = legalRaiderTiles(s);
      const leader = level === 'hard' ? leaderOf(s, id).id : null;
      const score = (t: number) => {
        if (level === 'easy') return Math.random() - (s.board.tiles[t].vertices.some((vx) => s.buildings[vx]?.owner === id) ? 1 : 0);
        let v = 0;
        for (const vx of s.board.tiles[t].vertices) {
          const b = s.buildings[vx];
          if (!b) continue;
          v += (b.owner === id ? -10 : b.owner === leader ? 2.5 : 1) * (b.kind === 'town' ? 2 : 1) * pips(s.board.tiles[t].number);
        }
        return v + Math.random();
      };
      return { type: 'moveRaider', tile: tiles.reduce((a, b) => (score(b) > score(a) ? b : a)) };
    }
    case 'steal': {
      const hand = (pid: string) => countTotal(s.players.find((p) => p.id === pid)!.hand);
      if (level === 'easy') return { type: 'steal', victim: pick(s.stealCandidates) };
      const worth = (pid: string) => hand(pid) + (level === 'hard' ? 2 * publicPoints(s, pid) : 0);
      return { type: 'steal', victim: s.stealCandidates.reduce((a, b) => (worth(b) > worth(a) ? b : a)) };
    }
    case 'roadBuilding':
      return { type: 'buildRoad', edge: roadTowardsGoodSpot(s, id) ?? pick(legalRoadSpots(s, id)) };
    case 'main':
    case 'extraBuild': {
      if (s.phase === 'main') {
        const follow = followUpOffer(s, id, level);
        if (follow === 'wait') return null;
        if (follow) return follow;
      }
      const tries: (Action | null)[] = [];
      const robbed = s.board.tiles[s.raiderTile]?.vertices.some((v) => s.buildings[v]?.owner === id);
      if (s.phase === 'main' && me.fortunes.includes('guard') && !s.fortunePlayedThisTurn && (level !== 'easy' || Math.random() < 0.5) && (level === 'easy' || robbed || me.fortunes.length > 1 || countTotal(me.hand) < 3))
        tries.push({ type: 'playGuard' });
      if (s.phase === 'main') tries.push(...fortuneTries(s, me, level), ...wardenTries(s, me, level));
      if (affords(me, COSTS.town)) {
        const towns = legalTownSpots(s, id);
        if (towns.length) tries.push({ type: 'buildTown', vertex: best(s, towns) });
      }
      const villages = legalVillageSpots(s, id);
      if (affords(me, COSTS.village) && villages.length) tries.push({ type: 'buildVillage', vertex: best(s, villages) });
      if (s.phase === 'main') tries.push(tradeOffer(s, me, level), usefulBankTrade(s, me));
      // Only lay roads when there is nowhere to build a village yet.
      if (affords(me, COSTS.road) && !villages.length && me.roadsLeft > 0) tries.push(roadTowardsGoodSpot(s, id) === null ? null : { type: 'buildRoad', edge: roadTowardsGoodSpot(s, id)! });
      if (affords(me, COSTS.fortune) && !affords(me, COSTS.village) && (Math.random() < 0.5 || (level === 'hard' && countTotal(me.hand) > s.settings.discardLimit)))
        tries.push({ type: 'buyFortune' });
      if (isFrontier(s)) tries.push(...(s.phase === 'main' ? cardTries(s, me) : []), ...frontierTries(s, me));
      for (const a of tries) if (a && legal(s, id, a)) return a;
      if (s.phase === 'main' && cardsOf(me).length > 4) return { type: 'discardGuildCard', card: cheapestCard(cardsOf(me)) };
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
  for (const g of guilds) {
    if (guildBlocker(s, me.id, g)) continue;
    out.push({ type: 'buyGuildLevel', guild: g, ...(earnsCapital(s, me.id, g) && { vertex: bestCapitalSpot(s, me.id) }) });
  }
  if (countTotal(me.hand) > s.settings.discardLimit - 1 && affords(me, FRONTIER_COSTS.rampart)) {
    const spots = rampartSpots(s, me.id);
    if (spots.length) out.push({ type: 'buildRampart', vertex: spots[0] });
  }
  if (affords(me, { wool: 2, ore: 2 })) for (const [v] of mine) if (!promoteBlocker(s, me.id, v)) out.push({ type: 'promoteWarden', vertex: v });
  return out;
}

/** Dice for Foresight: the total that pays this bot most, with the red die high for Guild cards. Null if no total is worth it. */
function foresightDice(s: GameState, id: string): [number, number] | null {
  const gain = (total: number) => {
    let n = 0;
    for (const t of s.board.tiles) {
      if (t.number !== total || t.id === s.raiderTile) continue;
      for (const v of t.vertices) if (s.buildings[v]?.owner === id) n += s.buildings[v].kind === 'town' ? 2 : 1;
    }
    return n;
  };
  let best = 0;
  let bestGain = 1;
  for (let t = 2; t <= 12; t++) if (t !== 7 && gain(t) > bestGain) (best = t), (bestGain = gain(t));
  if (!best) return null;
  const red = Math.min(6, best - 1);
  return [best - red, red];
}

/** Guild cards worth playing now, best first. Anything not legal right now is skipped by the caller. */
function cardTries(s: GameState, me: Player): Action[] {
  const f = s.frontier!;
  const id = me.id;
  const out: Action[] = [];
  const has = (c: Parameters<typeof cardBlocker>[2]) => cardsOf(me).includes(c) && !cardBlocker(s, id, c);
  const others = s.players.filter((p) => p.id !== id);
  const leader = others.reduce((a, b) => (publicPoints(s, b.id) > publicPoints(s, a.id) ? b : a));
  const near = f.fleetLength - f.fleet;
  if (has('muster') && near <= 2) out.push({ type: 'playGuildCard', card: 'muster' });
  if (has('trader')) {
    const tiles = traderTiles(s, id);
    out.push({ type: 'playGuildCard', card: 'trader', tile: tiles.reduce((a, b) => (pips(s.board.tiles[b].number) > pips(s.board.tiles[a].number) ? b : a)) });
  }
  if (has('remedy')) for (const v of legalTownSpots(s, id)) out.push({ type: 'playGuildCard', card: 'remedy', vertex: v });
  if (has('harvest')) out.push({ type: 'playGuildCard', card: 'harvest' });
  if (has('deepShaft')) out.push({ type: 'playGuildCard', card: 'deepShaft' });
  if (has('feast')) out.push({ type: 'playGuildCard', card: 'feast' });
  if (has('demand')) {
    const want = RESOURCES.reduce((a, b) => (me.hand[b] < me.hand[a] ? b : a));
    out.push({ type: 'playGuildCard', card: 'demand', resource: want });
  }
  if (has('scarcity')) out.push({ type: 'playGuildCard', card: 'scarcity', good: GOODS.reduce((a, b) => (me.frontier!.goods[b] < me.frontier!.goods[a] ? b : a)) });
  if (has('exchange')) out.push({ type: 'playGuildCard', card: 'exchange', resource: RESOURCES.reduce((a, b) => (me.hand[b] > me.hand[a] ? b : a)) });
  if (has('broker')) {
    const rich = others.filter((p) => publicPoints(s, p.id) > publicPoints(s, id));
    if (rich.length) out.push({ type: 'playGuildCard', card: 'broker', victim: rich[0].id });
  }
  if (has('informant')) {
    const holder = others.reduce((a, b) => (cardsOf(b).length > cardsOf(a).length ? b : a));
    out.push({ type: 'playGuildCard', card: 'informant', victim: holder.id });
  }
  if (has('magistrate')) {
    const tiles = legalRaiderTiles(s);
    const score = (t: number) => s.board.tiles[t].vertices.reduce((n, v) => n + (s.buildings[v] ? (s.buildings[v].owner === id ? -5 : 1) : 0), 0);
    out.push({ type: 'playGuildCard', card: 'magistrate', tile: tiles.reduce((a, b) => (score(b) > score(a) ? b : a)) });
  }
  if (has('unrest') && publicPoints(s, leader.id) >= publicPoints(s, id)) out.push({ type: 'playGuildCard', card: 'unrest' });
  if (has('forge')) {
    const ok = wardensOf(s, id).filter(([v]) => !promoteBlocker(s, id, v)).map(([v]) => v);
    out.push({ type: 'playGuildCard', card: 'forge', vertices: ok.slice(0, 1) });
  }
  if (has('mason')) out.push({ type: 'playGuildCard', card: 'mason', vertex: rampartSpots(s, id)[0] });
  if (has('pathfinders') && legalRoadSpots(s, id).length) out.push({ type: 'playGuildCard', card: 'pathfinders' });
  if (has('defector')) {
    const victim = others.find((p) => defectorWarden(s, p.id) !== null);
    if (victim) out.push({ type: 'playGuildCard', card: 'defector', victim: victim.id });
  }
  if (has('scheme')) out.push({ type: 'playGuildCard', card: 'scheme', vertex: schemeTargets(s, id)[0] });
  if (has('scaffolding') && GUILDS.some((g) => guildBlocker(s, id, g)?.startsWith('You need ') && me.frontier!.goods[GUILD_GOOD[g]] + 1 >= me.frontier!.guilds[g] + 1))
    out.push({ type: 'playGuildCard', card: 'scaffolding' });
  return out;
}

// Frontier mode: goods, guilds, wardens, ramparts and the raiders' fleet.
// Everything here only runs when settings.mode is 'frontier'; classic games never touch it.
// The rules are written up in the Terran: Frontier rules spec.

import { GameError } from './errors';
import type { Rng } from './rng';
import {
  FRONTIER_COSTS,
  FRONTIER_LIMITS,
  GOODS,
  GUILDS,
  GUILD_CARDS,
  GUILD_GOOD,
  RESOURCES,
  TERRAIN_GOOD,
  TERRAIN_RESOURCE,
  countGoods,
  countTotal,
  emptyGoods,
  statsOf,
  type Action,
  type Card,
  type FrontierState,
  type GameState,
  type Good,
  type Guild,
  type GuildCardId,
  type OmenFace,
  type Player,
  type PlayerFrontier,
  type Resource,
  type ResourceCounts,
  type Warden,
  type WardenRank,
} from './types';

const fail = (msg: string): never => {
  throw new GameError(msg);
};

const GOODS_IN_BANK = (players: number) => (players <= 4 ? 12 : players <= 6 ? 15 : 18);

export const GUILD_NAMES: Record<Guild, string> = { learning: 'Learning', commerce: 'Commerce', order: 'Order' };
export const GOOD_NAMES: Record<Good, string> = { charts: 'Charts', cloth: 'Cloth', coin: 'Coin' };
export const PERK_NAMES: Record<Guild, string> = { learning: 'Wellspring', commerce: 'Counting House', order: 'Citadel' };
export const RANK_NAMES: Record<WardenRank, string> = { 1: 'Scout', 2: 'Guard', 3: 'Champion' };

/** Fleet track length, fixed by the rules: more players means more rolls per round, so the fleet sails further. */
export const fleetLengthFor = (players: number) => (players <= 4 ? 7 : 9);

export function newFrontierState(playerCount: number, rng?: Rng): FrontierState {
  const goodsBank = emptyGoods();
  for (const g of GOODS) goodsBank[g] = GOODS_IN_BANK(playerCount);
  return {
    omen: null,
    fleet: 0,
    fleetLength: fleetLengthFor(playerCount),
    raids: 0,
    wardens: {},
    ramparts: {},
    capitals: { learning: null, commerce: null, order: null },
    goodsBank,
    pendingLoss: [],
    pendingWellspring: [],
    displaced: null,
    pendingRoll: null,
    decks: rng ? newGuildDecks(rng) : undefined,
    trader: null,
    pendingCardDiscard: [],
    turnEffects: {},
    cardPick: null,
  };
}

/** The three Guild decks, shuffled. The top card is the last one. */
export function newGuildDecks(rng: Rng): Record<Guild, GuildCardId[]> {
  const decks = {} as Record<Guild, GuildCardId[]>;
  for (const g of GUILDS) {
    const deck: GuildCardId[] = [];
    for (const [card, n] of Object.entries(GUILD_CARDS[g])) for (let i = 0; i < n; i++) deck.push(card as GuildCardId);
    decks[g] = rng.shuffle(deck);
  }
  return decks;
}

export const newPlayerFrontier = (): PlayerFrontier => ({
  goods: emptyGoods(),
  guilds: { learning: 0, commerce: 0, order: 0 },
  shields: 0,
  cards: [],
  pointCards: [],
});

// ---------------------------------------------------------------------------
// Queries

export const isFrontier = (s: Pick<GameState, 'settings' | 'frontier'>) => s.settings.mode === 'frontier' && !!s.frontier;

const pf = (p: Player) => p.frontier!;

export const wardenAt = (s: GameState, v: number): Warden | undefined => s.frontier?.wardens[v];

/** No building and no warden on this intersection. */
export const vertexEmpty = (s: GameState, v: number) => !s.buildings[v] && !wardenAt(s, v);

/** True when an opponent's building or warden stands here, which stops roads and road lengths. */
export function blockedFor(s: GameState, v: number, id: string): boolean {
  const b = s.buildings[v];
  if (b && b.owner !== id) return true;
  const w = wardenAt(s, v);
  return !!w && w.owner !== id;
}

export function robberLocked(s: GameState): boolean {
  return isFrontier(s) && s.frontier!.raids === 0;
}

export function rampartCount(s: GameState, id: string) {
  return Object.values(s.frontier?.ramparts ?? {}).filter((o) => o === id).length;
}

/** Cards a player may hold on a 7 before discarding. */
export function discardLimitFor(s: GameState, id: string) {
  return s.settings.discardLimit + 2 * rampartCount(s, id);
}

/** Resources plus goods. */
export function handSize(p: Player) {
  return countTotal(p.hand) + (p.frontier ? countGoods(p.frontier.goods) : 0);
}

/** Capitals, Shields, point cards and the Trader. */
export function frontierPoints(s: GameState, id: string): number {
  if (!isFrontier(s)) return 0;
  const f = s.frontier!;
  const caps = GUILDS.filter((g) => f.capitals[g]?.owner === id).length;
  const p = s.players.find((x) => x.id === id);
  const trader = f.trader?.owner === id ? 1 : 0;
  return caps * 2 + (p?.frontier?.shields ?? 0) + (p?.frontier?.pointCards?.length ?? 0) + trader;
}

/** Points everyone can see. Lives here (not in the engine) so Guild cards can use it without an import cycle. */
export function publicPoints(s: GameState, id: string): number {
  let vp = 0;
  for (const b of Object.values(s.buildings)) if (b.owner === id) vp += b.kind === 'town' ? 2 : 1;
  if (s.grandRoute === id) vp += 2;
  if (s.strongestGuard === id) vp += 2;
  return vp + frontierPoints(s, id);
}

export const capitalAt = (s: GameState, v: number): Guild | null =>
  GUILDS.find((g) => s.frontier?.capitals[g]?.vertex === v) ?? null;

export function wardensOf(s: GameState, id: string): [number, Warden][] {
  return Object.entries(s.frontier?.wardens ?? {})
    .filter(([, w]) => w.owner === id)
    .map(([v, w]) => [Number(v), w]);
}

export const wardenCount = (s: GameState, id: string, rank: WardenRank) => wardensOf(s, id).filter(([, w]) => w.rank === rank).length;

/** Empty intersections touched by one of the player's roads: where a new warden can go. */
export function wardenSpots(s: GameState, id: string): number[] {
  if (!isFrontier(s)) return [];
  return s.board.vertices.filter((v) => vertexEmpty(s, v.id) && v.edges.some((e) => s.roads[e] === id)).map((v) => v.id);
}

/**
 * Walks the player's road network from `from`. Returns the empty intersections it reaches, and
 * the intersections where it runs into an opponent's warden (which it does not walk past).
 */
function walkNetwork(s: GameState, id: string, from: number) {
  if (!s.board.vertices[from]) return { empty: [], rivals: [] };
  const seen = new Set([from]);
  const empty: number[] = [];
  const rivals: number[] = [];
  const queue = [from];
  while (queue.length) {
    const v = queue.shift()!;
    for (const e of s.board.vertices[v].edges) {
      if (s.roads[e] !== id) continue;
      const edge = s.board.edges[e];
      const next = edge.a === v ? edge.b : edge.a;
      if (seen.has(next)) continue;
      seen.add(next);
      const w = wardenAt(s, next);
      if (w && w.owner !== id) {
        rivals.push(next);
        continue;
      }
      const b = s.buildings[next];
      if (b && b.owner !== id) continue;
      if (vertexEmpty(s, next)) empty.push(next);
      queue.push(next);
    }
  }
  return { empty, rivals };
}

/** A warden can act if it was already active when this turn began. */
export const canAct = (s: GameState, w: Warden) => w.active && w.activatedTurn < s.turnNumber;

export const moveSpots = (s: GameState, id: string, from: number) => walkNetwork(s, id, from).empty;

export function pushTargets(s: GameState, id: string, from: number): number[] {
  const w = wardenAt(s, from);
  if (!w) return [];
  return walkNetwork(s, id, from).rivals.filter((v) => wardenAt(s, v)!.rank < w.rank);
}

export function canChase(s: GameState, v: number) {
  return !robberLocked(s) && s.board.tiles[s.raiderTile].vertices.includes(v);
}

export function rampartSpots(s: GameState, id: string): number[] {
  if (!isFrontier(s) || rampartCount(s, id) >= FRONTIER_LIMITS.ramparts) return [];
  return Object.entries(s.buildings)
    .filter(([v, b]) => b.owner === id && b.kind === 'town' && !s.frontier!.ramparts[Number(v)])
    .map(([v]) => Number(v));
}

/** Total strength of the raiders: every town on the board. */
export const raidStrength = (s: GameState) => Object.values(s.buildings).filter((b) => b.kind === 'town').length;

export function defenceOf(s: GameState, id: string) {
  return wardensOf(s, id).reduce((sum, [, w]) => sum + (w.active ? w.rank : 0), 0);
}

export const islandDefence = (s: GameState) => s.players.reduce((sum, p) => sum + defenceOf(s, p.id), 0);

/** Towns a raid can take from this player (Capitals are safe). */
export function losableTowns(s: GameState, id: string): number[] {
  return Object.entries(s.buildings)
    .filter(([v, b]) => b.owner === id && b.kind === 'town' && !capitalAt(s, Number(v)))
    .map(([v]) => Number(v));
}

const ownsTown = (s: GameState, id: string) => Object.values(s.buildings).some((b) => b.owner === id && b.kind === 'town');

/** Goods needed for the next level of a guild (level n costs n). */
export const guildCost = (level: number) => level + 1;

/** What the next level costs this player now: Scaffolding takes 1 off once per turn. */
export function guildPrice(s: GameState, level: number): number {
  return Math.max(0, guildCost(level) - (s.frontier?.turnEffects?.scaffolding === 'ready' ? 1 : 0));
}

/** Why a guild level can't be bought now, or null if it can. */
export function guildBlocker(s: GameState, id: string, g: Guild): string | null {
  const p = s.players.find((x) => x.id === id);
  if (!p?.frontier || !isFrontier(s)) return 'Guilds are a Frontier rule';
  const level = p.frontier.guilds[g];
  if (level >= 5) return 'Already at the top level';
  if (!ownsTown(s, id)) return 'You need a Town first';
  const next = level + 1;
  if (next >= 4 && s.frontier!.capitals[g]?.owner !== id && !capitalSpots(s, id).length) return 'You need a Town without a Capital';
  const price = guildPrice(s, level);
  if (p.frontier.goods[GUILD_GOOD[g]] < price) return `You need ${price} ${GOOD_NAMES[GUILD_GOOD[g]]}`;
  return null;
}

/** True when this player's next level in a guild raises its Capital, or takes it from a holder below level 5. */
export function earnsCapital(s: GameState, id: string, g: Guild): boolean {
  const levelOf = (who: string) => s.players.find((p) => p.id === who)?.frontier?.guilds[g] ?? 0;
  const next = levelOf(id) + 1;
  const cap = s.frontier?.capitals[g];
  if (next !== 4 && next !== 5) return false;
  return !cap || (cap.owner !== id && next === 5 && levelOf(cap.owner) < 5);
}

/** Towns that can become a Capital: any of the player's Towns that isn't one already. */
export const capitalSpots = losableTowns;

/** The Town bots turn into a Capital: the one on the best numbers. */
export function bestCapitalSpot(s: GameState, id: string): number {
  const pips = (v: number) =>
    s.board.vertices[v].tiles.reduce((n, t) => {
      const num = s.board.tiles[t].number;
      return n + (num === null ? 0 : 6 - Math.abs(7 - num));
    }, 0);
  return capitalSpots(s, id).reduce((a, b) => (pips(b) > pips(a) ? b : a));
}

/** Caravan or the Trader can make a card trade 2 for 1 this turn. */
export function cardRateBonus(s: GameState, id: string, c: Card): number | null {
  const f = s.frontier;
  if (!f) return null;
  if (f.turnEffects?.caravan === c && s.players[s.current]?.id === id) return 2;
  if (f.trader?.owner === id && TERRAIN_RESOURCE[s.board.tiles[f.trader.tile].terrain] === c) return 2;
  return null;
}

/** Bank rate for trading away a good. */
export function goodRate(s: GameState, id: string, g?: Good): number {
  const p = s.players.find((x) => x.id === id);
  if ((p?.frontier?.guilds.commerce ?? 0) >= 3) return 2;
  if (g && cardRateBonus(s, id, g)) return 2;
  for (const [v, b] of Object.entries(s.buildings)) {
    if (b.owner !== id) continue;
    const h = s.board.vertices[Number(v)].harbor;
    if (h !== null && s.board.harbors[h].resource === null) return 3;
  }
  return 4;
}

export function hasRuined(s: GameState, id: string) {
  return Object.values(s.buildings).some((b) => b.owner === id && b.kind === 'ruined');
}

export function promoteBlocker(s: GameState, id: string, v: number): string | null {
  const w = wardenAt(s, v);
  if (!w || w.owner !== id) return 'That is not your warden';
  if (w.rank >= 3) return 'Already a Champion';
  if (w.promotedTurn === s.turnNumber) return 'Promote a warden once per turn';
  const next = (w.rank + 1) as WardenRank;
  if (next === 3 && s.players.find((p) => p.id === id)!.frontier!.guilds.order < 3) return 'Champions need Citadel (Order level 3)';
  if (wardenCount(s, id, next) >= FRONTIER_LIMITS.wardensPerRank) return `You have no ${RANK_NAMES[next]} left`;
  return null;
}

// ---------------------------------------------------------------------------
// Turn steps the engine calls

export interface Ctx {
  now: number;
  rng: Rng;
  log: (text: string, player?: string) => void;
}

const OMEN_FACES: OmenFace[] = ['ship', 'ship', 'ship', 'learning', 'commerce', 'order'];

/** Rolls the Omen die and sails the fleet. Returns true if the raiders land on this roll. */
export function rollOmen(s: GameState, ctx: Ctx): boolean {
  const f = s.frontier!;
  f.omen = OMEN_FACES[ctx.rng.int(6)];
  if (f.omen !== 'ship') return false;
  f.fleet = Math.min(f.fleetLength, f.fleet + 1);
  const left = f.fleetLength - f.fleet;
  ctx.log(left ? `The raiders' fleet sails closer (${left} to go).` : `The raiders' fleet lands!`);
  return left === 0;
}

/** Resolves a raid. Leaves players who must pick a town in pendingLoss. Returns tied top defenders, who each draw a Guild card. */
export function resolveRaid(s: GameState, ctx: Ctx): Player[] {
  let tied: Player[] = [];
  const f = s.frontier!;
  const strength = raidStrength(s);
  const defence = islandDefence(s);
  ctx.log(`Raid: raiders ${strength}, island ${defence}.`);
  const raids = s.stats ? (s.stats.raids ??= { held: 0, fell: 0 }) : null;
  if (strength > 0 && raids) raids[defence >= strength ? 'held' : 'fell']++;
  if (strength > 0 && defence >= strength) {
    const best = Math.max(...s.players.map((p) => defenceOf(s, p.id)));
    const leaders = s.players.filter((p) => defenceOf(s, p.id) === best);
    if (leaders.length === 1) {
      pf(leaders[0]).shields++;
      ctx.log(`The island holds! ${leaders[0].name} earns a Shield of Terran.`, leaders[0].id);
    } else {
      ctx.log(`The island holds! ${leaders.map((p) => p.name).join(' and ')} tie as top defenders and each draw a Guild card.`);
      tied = leaders;
    }
  } else if (strength > 0) {
    const exposed = s.players.filter((p) => losableTowns(s, p.id).length > 0);
    if (exposed.length) {
      const low = Math.min(...exposed.map((p) => defenceOf(s, p.id)));
      for (const p of exposed.filter((x) => defenceOf(s, x.id) === low)) {
        // Every loser taps the town they give up, even with only one, so the loss never comes as a surprise.
        f.pendingLoss.push(p.id);
      }
    }
    ctx.log('The island falls to the raiders.');
  }
  f.fleet = 0;
  f.raids++;
  for (const w of Object.values(f.wardens)) w.active = false;
  return tied;
}

/** A raided town becomes a village (or a ruined town if no village piece is left). Its rampart goes. */
export function loseTown(s: GameState, p: Player, v: number, ctx: Ctx) {
  const f = s.frontier!;
  p.townsLeft++;
  if (p.villagesLeft > 0) {
    p.villagesLeft--;
    s.buildings[v] = { owner: p.id, kind: 'village' };
  } else {
    s.buildings[v] = { owner: p.id, kind: 'ruined' };
  }
  delete f.ramparts[v];
  f.pendingLoss = f.pendingLoss.filter((id) => id !== p.id);
  const st = statsOf(s, p.id);
  st.townsLost = (st.townsLost ?? 0) + 1;
  ctx.log(`${p.name} loses a Town to the raiders.`, p.id);
}

/**
 * Frontier production: villages give 1 resource; towns give 2 resources, or 1 resource + 1 good
 * on forest, pasture and mountain. Returns the players who gained nothing (for Wellspring).
 */
export function produceFrontier(
  s: GameState,
  roll: number,
  ctx: Ctx,
  onGain: (id: string, r: Resource, n: number) => void,
  onBlocked: (id: string, n: number) => void,
  /** Gold pays cards of the player's choice (picked later, like Wellspring). */
  onGold: (id: string, n: number) => void = () => {},
): string[] {
  const f = s.frontier!;
  const owedR = new Map<Resource, Map<string, number>>();
  const owedG = new Map<Good, Map<string, number>>();
  const add = <K>(m: Map<K, Map<string, number>>, k: K, id: string, n: number) => {
    if (!m.has(k)) m.set(k, new Map());
    m.get(k)!.set(id, (m.get(k)!.get(id) ?? 0) + n);
  };
  const gold = new Map<string, number>();
  for (const tile of s.board.tiles) {
    // Tiles still in fog pay nothing until a road uncovers them.
    if (tile.number !== roll || s.fog?.includes(tile.id)) continue;
    if (tile.terrain === 'gold') {
      for (const v of tile.vertices) {
        const b = s.buildings[v];
        if (!b) continue;
        const n = b.kind === 'town' ? 2 : 1;
        if (tile.id === s.raiderTile) onBlocked(b.owner, n);
        else gold.set(b.owner, (gold.get(b.owner) ?? 0) + n);
      }
      continue;
    }
    const r = TERRAIN_RESOURCE[tile.terrain];
    if (!r) continue;
    const good = TERRAIN_GOOD[tile.terrain];
    for (const v of tile.vertices) {
      const b = s.buildings[v];
      if (!b) continue;
      const town = b.kind === 'town';
      if (tile.id === s.raiderTile) {
        onBlocked(b.owner, town ? 2 : 1);
        continue;
      }
      add(owedR, r, b.owner, town && !good ? 2 : 1);
      if (town && good) add(owedG, good, b.owner, 1);
    }
  }
  const gained = new Set<string>();
  const gains: string[] = [];
  const byId = (id: string) => s.players.find((p) => p.id === id)!;
  for (const [id, n] of gold) {
    onGold(id, n);
    gained.add(id);
    gains.push(`${byId(id).name} strikes Gold (${n} card${n > 1 ? 's' : ''} of their choice)`);
  }
  for (const [r, owed] of owedR) {
    const total = [...owed.values()].reduce((a, b) => a + b, 0);
    if (total > s.bank[r] && owed.size > 1) {
      ctx.log(`The bank is short of ${r}, so nobody gets any.`);
      continue;
    }
    for (const [id, n] of owed) {
      const got = Math.min(n, s.bank[r]);
      s.bank[r] -= got;
      byId(id).hand[r] += got;
      if (got) gained.add(id), gains.push(`${byId(id).name} +${got} ${r}`), onGain(id, r, got);
    }
  }
  for (const [g, owed] of owedG) {
    const total = [...owed.values()].reduce((a, b) => a + b, 0);
    if (total > f.goodsBank[g] && owed.size > 1) {
      ctx.log(`The bank is short of ${GOOD_NAMES[g]}, so nobody gets any.`);
      continue;
    }
    for (const [id, n] of owed) {
      const got = Math.min(n, f.goodsBank[g]);
      f.goodsBank[g] -= got;
      pf(byId(id)).goods[g] += got;
      if (got) {
        const st = statsOf(s, id);
        (st.goodsProduced ??= emptyGoods())[g] += got;
        gained.add(id);
        gains.push(`${byId(id).name} +${got} ${GOOD_NAMES[g]}`);
      }
    }
  }
  if (gains.length) ctx.log(gains.join(', '));
  return s.players.filter((p) => !gained.has(p.id)).map((p) => p.id);
}

/** Players with Wellspring who got nothing this roll and can take something. */
export function wellspringFor(s: GameState, emptyHanded: string[]): string[] {
  if (!RESOURCES.some((r) => s.bank[r] > 0)) return [];
  return emptyHanded.filter((id) => (s.players.find((p) => p.id === id)!.frontier?.guilds.learning ?? 0) >= 3);
}

/** Anyone who hasn't picked their Wellspring resource by the next roll gets the one the bank holds most of. */
export function settleWellspring(s: GameState, ctx: Ctx) {
  const f = s.frontier!;
  for (const id of f.pendingWellspring) {
    const r = RESOURCES.reduce((a, b) => (s.bank[b] > s.bank[a] ? b : a));
    if (s.bank[r] < 1) break;
    const p = s.players.find((x) => x.id === id)!;
    s.bank[r]--;
    p.hand[r]++;
    ctx.log(`${p.name} takes 1 ${r} from Wellspring.`, p.id);
  }
  f.pendingWellspring = [];
}

/** Card pool for stealing and random discards: resources and goods. */
export function cardPool(p: Player): (Resource | Good)[] {
  const pool: (Resource | Good)[] = [];
  for (const r of RESOURCES) for (let i = 0; i < p.hand[r]; i++) pool.push(r);
  if (p.frontier) for (const g of GOODS) for (let i = 0; i < p.frontier.goods[g]; i++) pool.push(g);
  return pool;
}

// ---------------------------------------------------------------------------
// Frontier actions

export interface ActionCtx extends Ctx {
  me: Player;
  isCurrent: boolean;
  requireTurn: () => void;
  requirePhase: (...phases: GameState['phase'][]) => void;
  canBuildNow: () => void;
  pay: (cost: Partial<ResourceCounts>) => void;
  setPhase: (phase: GameState['phase']) => void;
  beginRaider: () => void;
  continueRoll: (total: number) => void;
  updateGrandRoute: () => void;
}

const FRONTIER_ACTIONS = new Set<Action['type']>([
  'buildWarden',
  'activateWarden',
  'promoteWarden',
  'moveWarden',
  'pushWarden',
  'chaseRobber',
  'relocateWarden',
  'buildRampart',
  'buyGuildLevel',
  'placeCapital',
  'loseTown',
  'takeWellspring',
]);

/** What a player may still do while they owe a Town for a Capital: only picks that are waiting on them anyway. */
const WHILE_PLACING_CAPITAL: ReadonlySet<Action['type']> = new Set<Action['type']>(['placeCapital', 'takeWellspring', 'takeGold', 'discardGuildCard', 'cancelTrade']);

export const mustPlaceCapitalFirst = (s: GameState, id: string, a: Action) =>
  s.frontier?.pendingCapital?.player === id && !WHILE_PLACING_CAPITAL.has(a.type);

export const isFrontierAction = (a: Action) => FRONTIER_ACTIONS.has(a.type);

export function applyFrontierAction(s: GameState, action: Action, c: ActionCtx) {
  if (!isFrontier(s)) fail('That is a Frontier rule');
  const f = s.frontier!;
  const me = c.me;
  const myWarden = (v: number) => {
    const w = wardenAt(s, v);
    if (!w || w.owner !== me.id) fail('That is not your warden');
    return w!;
  };
  const readyToAct = (v: number) => {
    c.requirePhase('main');
    c.requireTurn();
    const w = myWarden(v);
    if (!canAct(s, w)) fail(w.active ? 'A warden activated this turn can act next turn' : 'Activate this warden first');
    return w;
  };

  switch (action.type) {
    case 'buildWarden': {
      c.canBuildNow();
      if (wardenCount(s, me.id, 1) >= FRONTIER_LIMITS.wardensPerRank) fail('You have no Scouts left');
      if (!wardenSpots(s, me.id).includes(action.vertex)) fail('Place a warden on an empty spot on your roads');
      c.pay(FRONTIER_COSTS.warden);
      f.wardens[action.vertex] = { owner: me.id, rank: 1, active: false, activatedTurn: -1, promotedTurn: -1 };
      c.updateGrandRoute(); // a warden between two rival roads cuts them
      c.log(`${me.name} places a Scout.`, me.id);
      break;
    }
    case 'activateWarden': {
      c.canBuildNow();
      const w = myWarden(action.vertex);
      if (w.active) fail('That warden is already active');
      c.pay(FRONTIER_COSTS.activate);
      w.active = true;
      w.activatedTurn = s.turnNumber;
      c.log(`${me.name} activates a ${RANK_NAMES[w.rank]}.`, me.id);
      break;
    }
    case 'promoteWarden': {
      c.canBuildNow();
      const why = promoteBlocker(s, me.id, action.vertex);
      if (why) fail(why);
      c.pay(FRONTIER_COSTS.promote);
      const w = f.wardens[action.vertex];
      w.rank = (w.rank + 1) as WardenRank;
      w.promotedTurn = s.turnNumber;
      c.log(`${me.name} promotes a warden to ${RANK_NAMES[w.rank]}.`, me.id);
      break;
    }
    case 'moveWarden': {
      const w = readyToAct(action.from);
      if (!moveSpots(s, me.id, action.from).includes(action.to)) fail('The warden can only move along your roads to an empty spot');
      delete f.wardens[action.from];
      f.wardens[action.to] = { ...w, active: false };
      c.updateGrandRoute();
      c.log(`${me.name} moves a ${RANK_NAMES[w.rank]}.`, me.id);
      break;
    }
    case 'pushWarden': {
      const w = readyToAct(action.from);
      if (!pushTargets(s, me.id, action.from).includes(action.target)) fail('You can only push a weaker warden on your road network');
      const victim = f.wardens[action.target];
      const owner = s.players.find((p) => p.id === victim.owner)!;
      delete f.wardens[action.from];
      f.wardens[action.target] = { ...w, active: false };
      f.displaced = { owner: victim.owner, rank: victim.rank, active: victim.active, activatedTurn: victim.activatedTurn };
      c.log(`${me.name} pushes ${owner.name}'s ${RANK_NAMES[victim.rank]} away.`, me.id);
      if (wardenSpots(s, victim.owner).length) c.setPhase('pushRelocate');
      else {
        f.displaced = null;
        c.log(`${owner.name}'s warden has nowhere to go and leaves the board.`);
      }
      c.updateGrandRoute();
      break;
    }
    case 'relocateWarden': {
      c.requirePhase('pushRelocate');
      const d = f.displaced ?? fail('No warden is waiting to move');
      if (d.owner !== me.id) fail('It is not your warden');
      if (action.vertex === null) {
        c.log(`${me.name} takes the pushed warden off the board.`, me.id);
      } else {
        if (!wardenSpots(s, me.id).includes(action.vertex)) fail('Put it on an empty spot on your roads');
        f.wardens[action.vertex] = { owner: me.id, rank: d.rank, active: d.active, activatedTurn: d.activatedTurn, promotedTurn: -1 };
        c.log(`${me.name} moves the pushed warden.`, me.id);
      }
      f.displaced = null;
      c.updateGrandRoute();
      c.setPhase('main');
      break;
    }
    case 'chaseRobber': {
      const w = readyToAct(action.vertex);
      if (robberLocked(s)) fail('The Robber is locked until the raiders first land');
      if (!canChase(s, action.vertex)) fail('That warden is not next to the Robber');
      w.active = false;
      c.log(`${me.name}'s ${RANK_NAMES[w.rank]} chases the Robber.`, me.id);
      c.beginRaider();
      break;
    }
    case 'buildRampart': {
      c.canBuildNow();
      if (!rampartSpots(s, me.id).includes(action.vertex)) fail('Build a Rampart under one of your Towns (3 at most)');
      c.pay(FRONTIER_COSTS.rampart);
      f.ramparts[action.vertex] = me.id;
      c.log(`${me.name} builds a Rampart.`, me.id);
      break;
    }
    case 'buyGuildLevel': {
      c.canBuildNow();
      const g = action.guild;
      const why = guildBlocker(s, me.id, g);
      if (why) fail(why);
      const earns = earnsCapital(s, me.id, g);
      const mine = pf(me);
      const cost = guildPrice(s, mine.guilds[g]);
      if (f.turnEffects?.scaffolding === 'ready') f.turnEffects.scaffolding = 'used';
      mine.goods[GUILD_GOOD[g]] -= cost;
      f.goodsBank[GUILD_GOOD[g]] += cost;
      const level = ++mine.guilds[g];
      c.log(`${me.name} raises ${GUILD_NAMES[g]} to level ${level}.`, me.id);
      if (level === 3) c.log(`${me.name} unlocks ${PERK_NAMES[g]}.`, me.id);
      if (earns) f.pendingCapital = { player: me.id, guild: g };
      break;
    }
    case 'placeCapital': {
      if (f.pendingCapital?.player !== me.id) fail('You have no Capital to place');
      const g = f.pendingCapital!.guild;
      if (!capitalSpots(s, me.id).includes(action.vertex)) fail('Pick one of your Towns that is not a Capital yet');
      const cap = f.capitals[g];
      const holder = cap && s.players.find((p) => p.id === cap.owner);
      f.capitals[g] = { owner: me.id, vertex: action.vertex };
      f.pendingCapital = null;
      c.log(holder ? `${me.name} takes the ${GUILD_NAMES[g]} Capital from ${holder.name}.` : `${me.name} raises the ${GUILD_NAMES[g]} Capital.`, me.id);
      break;
    }
    case 'loseTown': {
      c.requirePhase('raidLoss');
      if (!f.pendingLoss.includes(me.id)) fail('You do not need to give up a Town');
      if (!losableTowns(s, me.id).includes(action.vertex)) fail('Pick one of your Towns (not a Capital)');
      loseTown(s, me, action.vertex, c);
      if (!f.pendingLoss.length) {
        const total = f.pendingRoll!;
        f.pendingRoll = null;
        c.continueRoll(total);
      }
      break;
    }
    case 'takeWellspring': {
      // Wellspring never holds up the turn: you pick whenever you like until your next roll comes round.
      if (!f.pendingWellspring.includes(me.id)) fail('Wellspring has nothing for you this roll');
      if (!RESOURCES.some((r) => s.bank[r] > 0)) {
        f.pendingWellspring = f.pendingWellspring.filter((id) => id !== me.id);
        c.log('The bank is empty, so Wellspring gives nothing.');
        break;
      }
      if (s.bank[action.resource] < 1) fail(`The bank has no ${action.resource} left`);
      s.bank[action.resource]--;
      me.hand[action.resource]++;
      f.pendingWellspring = f.pendingWellspring.filter((id) => id !== me.id);
      c.log(`${me.name} takes 1 ${action.resource} from Wellspring.`, me.id);
      break;
    }
    default:
      fail('Unknown action');
  }
}

/** Who has to act in a Frontier-only phase. */
export function frontierActors(s: GameState): string[] | null {
  const f = s.frontier;
  if (!f) return null;
  if (s.phase === 'raidLoss') return [...f.pendingLoss];
  if (s.phase === 'pushRelocate') return f.displaced ? [f.displaced.owner] : [];
  if (s.phase === 'cardPick') return f.cardPick ? [f.cardPick.by] : [];
  if (s.phase === 'cardChoice') return f.cardChoice?.queue.length ? [f.cardChoice.queue[0]] : [];
  return null;
}

/** A sensible default for each Frontier-only phase, for the turn timer and bots. */
export function defaultFrontierAction(s: GameState, id: string): Action | null {
  const f = s.frontier;
  if (!f) return null;
  if (f.pendingCapital?.player === id) return { type: 'placeCapital', vertex: bestCapitalSpot(s, id) };
  if (s.phase === 'raidLoss' && f.pendingLoss.includes(id)) {
    const towns = losableTowns(s, id);
    const value = (v: number) => (f.ramparts[v] ? 100 : 0) + s.board.vertices[v].tiles.length;
    return { type: 'loseTown', vertex: towns.reduce((a, b) => (value(b) < value(a) ? b : a)) };
  }
  if (s.phase !== 'ended' && f.pendingWellspring.includes(id)) {
    const r = RESOURCES.reduce((a, b) => (s.bank[b] > s.bank[a] ? b : a));
    return { type: 'takeWellspring', resource: r };
  }
  if (s.phase === 'pushRelocate' && f.displaced?.owner === id) {
    const spots = wardenSpots(s, id);
    return { type: 'relocateWarden', vertex: spots.length ? spots[0] : null };
  }
  return null;
}

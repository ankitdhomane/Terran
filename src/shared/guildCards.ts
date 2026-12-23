// Frontier Guild cards: the three decks, who draws, the hand limit and every card's effect.
// The rules are in the "Guild cards" section of the Terran: Frontier rules spec.

import { GameError } from './errors';
import {
  GOODS,
  GUILDS,
  GUILD_CARDS,
  GUILD_HAND_LIMIT,
  POINT_CARDS,
  RESOURCES,
  TERRAIN_RESOURCE,
  isGood,
  statsOf,
  type Action,
  type Card,
  type CardChoice,
  type GameState,
  type Good,
  type Guild,
  type GuildCardId,
  type Player,
  type Resource,
  type ResourceCounts,
  type WardenRank,
} from './types';
import {
  GUILD_NAMES,
  RANK_NAMES,
  handSize,
  promoteBlocker,
  publicPoints as publicPointsOf,
  rampartSpots,
  wardenCount,
  wardenSpots,
  wardensOf,
  type Ctx,
} from './frontier';

const fail = (msg: string): never => {
  throw new GameError(msg);
};

/** Display names, in Terran's own words. */
export const CARD_NAMES: Record<GuildCardId, string> = {
  foresight: 'Foresight',
  scaffolding: 'Scaffolding',
  mason: 'Mason',
  surveyor: 'Surveyor',
  harvest: 'Harvest',
  remedy: 'Remedy',
  deepShaft: 'Deep Shaft',
  library: 'Library',
  pathfinders: 'Pathfinders',
  forge: 'Forge',
  exchange: 'Exchange',
  broker: 'Broker',
  caravan: 'Caravan',
  trader: 'Trader',
  demand: 'Demand',
  scarcity: 'Scarcity',
  magistrate: 'Magistrate',
  charter: 'Charter',
  defector: 'Defector',
  envoy: 'Envoy',
  scheme: 'Scheme',
  unrest: 'Unrest',
  informant: 'Informant',
  muster: 'Muster',
  feast: 'Feast',
};

/** One line on what each card does, shown on the card. */
export const CARD_TEXT: Record<GuildCardId, string> = {
  foresight: 'Before you roll, choose what the two dice show. The Omen die is still rolled.',
  scaffolding: 'Your next guild level this turn costs 1 good less.',
  mason: 'Build a Rampart for free under one of your Towns.',
  surveyor: 'Swap two number tokens. 2, 6, 8 and 12 cannot move.',
  harvest: 'Take 2 grain for each field your buildings touch.',
  remedy: 'Upgrade a Village to a Town for 2 ore and 1 grain.',
  deepShaft: 'Take 2 ore for each mountain your buildings touch.',
  library: '+1 point.',
  pathfinders: 'Build 2 roads for free.',
  forge: 'Promote up to 2 wardens for free.',
  exchange: 'Each opponent with goods gives you one of their choice; you give each of them one resource.',
  broker: 'See the cards of a player with more points than you and take 2.',
  caravan: 'Pick a card. Until your turn ends, trade it with the bank 2 for 1.',
  trader: 'Put the Trader next to your buildings: +1 point, and trade that tile 2 for 1.',
  demand: 'Name a resource. Each opponent gives you up to 2 of it.',
  scarcity: 'Name a good. Each opponent gives you 1 of it.',
  magistrate: 'Move the Robber and take a random card from everyone on its tile.',
  charter: '+1 point.',
  defector: "An opponent gives up a warden of their choice. You may place one of the same rank for free.",
  envoy: 'Remove an open-ended road. If it was yours, you may put it back elsewhere.',
  scheme: "Push away a rival's warden next to your roads.",
  unrest: 'Everyone with at least your points discards half their cards, picking which.',
  informant: "Look at an opponent's Guild cards and take one.",
  muster: 'Activate all your wardens for free.',
  feast: 'Everyone with more points than you gives you 2 cards of their choice.',
};

export const CARD_GUILD = Object.fromEntries(
  GUILDS.flatMap((g) => Object.keys(GUILD_CARDS[g]).map((c) => [c, g])),
) as Record<GuildCardId, Guild>;

export const isPointCard = (c: GuildCardId) => POINT_CARDS.includes(c);

/** Rough value for discarding and timer choices: lower goes first. */
const CARD_VALUE: Record<GuildCardId, number> = {
  library: 99, charter: 99, trader: 9, remedy: 8, forge: 7, pathfinders: 7, muster: 7, informant: 6, broker: 6,
  feast: 6, demand: 6, harvest: 5, deepShaft: 5, defector: 5, magistrate: 5, mason: 4, scaffolding: 4, exchange: 4,
  scarcity: 4, foresight: 4, unrest: 3, scheme: 3, caravan: 3, surveyor: 2, envoy: 2,
};

export const cardsOf = (p: Player): GuildCardId[] => p.frontier?.cards ?? [];
export const pointCardsOf = (p: Player): GuildCardId[] => p.frontier?.pointCards ?? [];

/** Red die values that give a player a card for a guild at this level: 1-2 at level 1 up to 1-6 at level 5. */
export const drawsOn = (level: number, red: number) => level >= 1 && red <= level + 1;

/** Played and discarded cards go under their deck. */
function returnCard(s: GameState, card: GuildCardId) {
  s.frontier!.decks?.[CARD_GUILD[card]].unshift(card);
}

/** Draws the top card of a deck for a player. Returns false if the deck is empty. */
export function drawCard(s: GameState, p: Player, g: Guild, ctx: Ctx): boolean {
  const f = s.frontier!;
  const deck = f.decks?.[g];
  if (!deck?.length) return false;
  const card = deck.pop()!;
  const pf = p.frontier!;
  const st = statsOf(s, p.id);
  (st.guildDrawn ??= { learning: 0, commerce: 0, order: 0 })[g]++;
  if (isPointCard(card)) {
    (pf.pointCards ??= []).push(card);
    ctx.log(`${p.name} draws ${CARD_NAMES[card]}: +1 point!`, p.id);
    return true;
  }
  (pf.cards ??= []).push(card);
  ctx.log(`${p.name} draws a ${GUILD_NAMES[g]} card.`, p.id);
  // Off your own turn you may not keep a 5th card. (On your turn you discard before ending it.)
  if (pf.cards.length > GUILD_HAND_LIMIT && s.players[s.current].id !== p.id) {
    f.pendingCardDiscard ??= [];
    if (!f.pendingCardDiscard.includes(p.id)) f.pendingCardDiscard.push(p.id);
  }
  return true;
}

/** The Omen die showed a guild: everyone high enough in it for the red die draws, in seat order from the roller. */
export function drawForOmen(s: GameState, g: Guild, red: number, ctx: Ctx) {
  const n = s.players.length;
  let anyone = false;
  for (let i = 0; i < n; i++) {
    const p = s.players[(s.current + i) % n];
    if (!drawsOn(p.frontier!.guilds[g], red)) continue;
    anyone = true;
    if (!drawCard(s, p, g, ctx)) {
      ctx.log(`The ${GUILD_NAMES[g]} deck is empty.`);
      break;
    }
  }
  if (!anyone) ctx.log(`${GUILD_NAMES[g]} omen: nobody draws on a red ${red}.`);
}

/** The deck a tied top defender draws from: the guild they are highest in. */
export function tieDeckFor(s: GameState, p: Player): Guild {
  const decks = s.frontier!.decks;
  return [...GUILDS].sort((a, b) => p.frontier!.guilds[b] - p.frontier!.guilds[a] || (decks?.[b].length ?? 0) - (decks?.[a].length ?? 0))[0];
}

/** The card a player would give up first. */
export function cheapestCard(cards: GuildCardId[]): GuildCardId {
  return cards.reduce((a, b) => (CARD_VALUE[b] < CARD_VALUE[a] ? b : a));
}

export function discardCard(s: GameState, p: Player, card: GuildCardId, ctx: Ctx) {
  const cards = cardsOf(p);
  const i = cards.indexOf(card);
  if (i < 0) fail("You don't have that card");
  cards.splice(i, 1);
  returnCard(s, card);
  const f = s.frontier!;
  if (cards.length <= GUILD_HAND_LIMIT) f.pendingCardDiscard = (f.pendingCardDiscard ?? []).filter((id) => id !== p.id);
  ctx.log(`${p.name} discards a Guild card.`, p.id);
}

/** Anyone still over the limit when the next roll comes gives up their least useful card. */
export function settleCardDiscards(s: GameState, ctx: Ctx) {
  for (const id of [...(s.frontier!.pendingCardDiscard ?? [])]) {
    const p = s.players.find((x) => x.id === id)!;
    while (cardsOf(p).length > GUILD_HAND_LIMIT) discardCard(s, p, cheapestCard(cardsOf(p)), ctx);
  }
  s.frontier!.pendingCardDiscard = [];
}

// ---------------------------------------------------------------------------
// Playing cards

export interface CardCtx extends Ctx {
  me: Player;
  requireTurn: () => void;
  requirePhase: (...phases: GameState['phase'][]) => void;
  pay: (cost: Partial<ResourceCounts>) => void;
  setPhase: (phase: GameState['phase']) => void;
  legalRoadSpots: () => number[];
  legalTownSpots: () => number[];
  legalRaiderTiles: () => number[];
  roll: (dice: [number, number]) => void;
  upgradeToTown: (vertex: number) => void;
  updateGrandRoute: () => void;
  uncoverFog: (edge: number) => void;
}

const byId = (s: GameState, id: string) => s.players.find((p) => p.id === id) ?? fail('No such player');

/** All the resources and goods a player holds, one entry per card. */
function pool(p: Player): Card[] {
  const out: Card[] = [];
  for (const r of RESOURCES) for (let i = 0; i < p.hand[r]; i++) out.push(r);
  for (const g of GOODS) for (let i = 0; i < p.frontier!.goods[g]; i++) out.push(g);
  return out;
}

const holds = (p: Player, c: Card) => (isGood(c) ? p.frontier!.goods[c] : p.hand[c]);

function move(from: Player, to: Player, c: Card, n = 1) {
  if (isGood(c)) {
    from.frontier!.goods[c] -= n;
    to.frontier!.goods[c] += n;
  } else {
    from.hand[c] -= n;
    to.hand[c] += n;
  }
}

/** What a player gives up by default (bots and the timer): whatever they hold most of. */
function mostHeld(p: Player, kinds: readonly Card[] = [...RESOURCES, ...GOODS]): Card | null {
  let best: Card | null = null;
  for (const c of kinds) if (holds(p, c) > 0 && (best === null || holds(p, c) > holds(p, best))) best = c;
  return best;
}

function toBank(s: GameState, p: Player, c: Card) {
  if (isGood(c)) {
    p.frontier!.goods[c]--;
    s.frontier!.goodsBank[c]++;
  } else {
    p.hand[c]--;
    s.bank[c]++;
  }
}

/** Tiles of a terrain that the player's buildings touch, each counted once. */
function touchedTiles(s: GameState, id: string, terrain: 'field' | 'mountain'): number {
  const tiles = new Set<number>();
  for (const [v, b] of Object.entries(s.buildings)) {
    if (b.owner !== id) continue;
    for (const t of s.board.vertices[Number(v)].tiles) if (s.board.tiles[t].terrain === terrain) tiles.add(t);
  }
  return tiles.size;
}

/** Land tiles next to one of the player's buildings, where the Trader may go. */
export function traderTiles(s: GameState, id: string): number[] {
  const tiles = new Set<number>();
  for (const [v, b] of Object.entries(s.buildings)) {
    if (b.owner !== id) continue;
    for (const t of s.board.vertices[Number(v)].tiles) if (TERRAIN_RESOURCE[s.board.tiles[t].terrain]) tiles.add(t);
  }
  return [...tiles];
}

/** Tiles whose number tokens Surveyor may swap. */
export function surveyorTiles(s: GameState): number[] {
  return s.board.tiles.filter((t) => t.number !== null && ![2, 6, 8, 12].includes(t.number)).map((t) => t.id);
}

/** Roads Envoy may remove: nothing else of the owner's at one of their ends. */
export function openRoads(s: GameState): number[] {
  const f = s.frontier;
  const bare = (v: number, edge: number, owner: string) =>
    s.buildings[v]?.owner !== owner &&
    f?.wardens[v]?.owner !== owner &&
    !s.board.vertices[v].edges.some((e) => e !== edge && s.roads[e] === owner);
  return Object.entries(s.roads)
    .map(([e, owner]) => [Number(e), owner] as const)
    .filter(([e, owner]) => bare(s.board.edges[e].a, e, owner) || bare(s.board.edges[e].b, e, owner))
    .map(([e]) => e);
}

/** Rival wardens touching one of the player's roads, which Scheme can push away. */
export function schemeTargets(s: GameState, id: string): number[] {
  return Object.entries(s.frontier?.wardens ?? {})
    .filter(([v, w]) => w.owner !== id && s.board.vertices[Number(v)].edges.some((e) => s.roads[e] === id))
    .map(([v]) => Number(v));
}

/** The warden a Defector victim gives up: their weakest, idle ones first. */
export function defectorWarden(s: GameState, victim: string): number | null {
  const mine = wardensOf(s, victim);
  if (!mine.length) return null;
  return mine.reduce((a, b) => (b[1].rank < a[1].rank || (b[1].rank === a[1].rank && !b[1].active && a[1].active) ? b : a))[0];
}

/** Why a card can't be played right now, for the client to grey it out. Null if it can. */
export function cardBlocker(s: GameState, id: string, card: GuildCardId): string | null {
  const p = s.players.find((x) => x.id === id);
  if (!p?.frontier || !s.frontier) return 'Guild cards are a Frontier rule';
  if (s.players[s.current].id !== id) return 'Play cards on your own turn';
  if (card === 'foresight') return s.phase === 'roll' ? null : 'Play Foresight before you roll';
  if (s.phase !== 'main') return s.phase === 'roll' ? 'Roll first' : "You can't play cards right now";
  const me = (x: Player) => x.id === id;
  const others = s.players.filter((x) => !me(x));
  const pts = (x: string) => publicPointsOf(s, x);
  // In a player's view, rivals' hands and Guild cards are hidden: only their counts are known.
  const view = s as GameState & { handCounts?: Record<string, number>; guildCardCounts?: Record<string, number> };
  const cardCount = (x: Player) => view.handCounts?.[x.id] ?? pool(x).length;
  const guildCount = (x: Player) => view.guildCardCounts?.[x.id] ?? cardsOf(x).length;
  switch (card) {
    case 'scaffolding':
      return s.frontier.turnEffects?.scaffolding ? 'One Scaffolding per turn' : null;
    case 'mason':
      return rampartSpots(s, id).length ? null : 'You need a Town without a Rampart';
    case 'harvest':
      return touchedTiles(s, id, 'field') ? null : 'Your buildings touch no fields';
    case 'deepShaft':
      return touchedTiles(s, id, 'mountain') ? null : 'Your buildings touch no mountains';
    case 'pathfinders':
      return p.roadsLeft > 0 ? null : 'You have no roads left';
    case 'forge':
      return wardensOf(s, id).some(([v]) => !promoteBlocker(s, id, v)) ? null : 'No warden can be promoted';
    case 'trader':
      return traderTiles(s, id).length ? null : 'You need a building next to a land tile';
    case 'broker':
      return others.some((x) => pts(x.id) > pts(id) && cardCount(x)) ? null : 'Nobody with more points has cards';
    case 'magistrate':
      return s.frontier.raids === 0 ? 'The Robber waits until the raiders first land' : null;
    case 'defector':
      return others.some((x) => wardensOf(s, x.id).length) ? null : 'No opponent has a warden';
    case 'envoy':
      return openRoads(s).length ? null : 'No road can be removed';
    case 'scheme':
      return schemeTargets(s, id).length ? null : "No rival warden touches your roads";
    case 'informant':
      return others.some((x) => guildCount(x)) ? null : 'No opponent holds Guild cards';
    case 'muster':
      if (!wardensOf(s, id).length) return 'You have no wardens yet';
      return wardensOf(s, id).some(([, w]) => !w.active) ? null : 'All your wardens are already active';
    case 'feast':
      return others.some((x) => pts(x.id) > pts(id)) ? null : 'Nobody has more points than you';
    case 'unrest':
      return others.some((x) => pts(x.id) >= pts(id)) ? null : 'Nobody has as many points as you';
    default:
      return null;
  }
}

export function playGuildCard(s: GameState, action: Extract<Action, { type: 'playGuildCard' }>, c: CardCtx) {
  const f = s.frontier!;
  const me = c.me;
  const card = action.card;
  if (isPointCard(card)) fail('Point cards score by themselves');
  const hand = cardsOf(me);
  if (!hand.includes(card)) fail(`You don't have ${CARD_NAMES[card]}`);
  const why = cardBlocker(s, me.id, card); // covers whose turn it is and the phase
  if (why) fail(why);
  c.requireTurn();
  c.requirePhase(card === 'foresight' ? 'roll' : 'main');
  const others = s.players.filter((p) => p.id !== me.id);
  const seatOrder = () => {
    const n = s.players.length;
    const i = s.players.indexOf(me);
    return Array.from({ length: n - 1 }, (_, k) => s.players[(i + 1 + k) % n]);
  };
  // Check the card's choices before anything changes, then take it out of the hand.
  const spend = () => {
    hand.splice(hand.indexOf(card), 1);
    returnCard(s, card);
    const played = (statsOf(s, me.id).guildPlayed ??= {});
    played[card] = (played[card] ?? 0) + 1;
    c.log(`${me.name} plays ${CARD_NAMES[card]}.`, me.id);
  };

  switch (card) {
    case 'foresight': {
      const dice = action.dice ?? fail('Pick the two dice');
      spend();
      c.roll(dice);
      return;
    }
    case 'scaffolding':
      spend();
      f.turnEffects = { ...f.turnEffects, scaffolding: 'ready' };
      return;
    case 'mason': {
      const v = action.vertex ?? fail('Pick one of your Towns');
      if (!rampartSpots(s, me.id).includes(v)) fail('Pick one of your Towns without a Rampart');
      spend();
      f.ramparts[v] = me.id;
      return;
    }
    case 'surveyor': {
      const [a, b] = action.tiles ?? fail('Pick two number tokens');
      const ok = surveyorTiles(s);
      if (a === b || !ok.includes(a) || !ok.includes(b)) fail('Pick two different tokens (not 2, 6, 8 or 12)');
      if (s.board.tiles[a].number === s.board.tiles[b].number) fail('Pick two tokens with different numbers');
      spend();
      const ta = s.board.tiles[a];
      const tb = s.board.tiles[b];
      [ta.number, tb.number] = [tb.number, ta.number];
      c.log(`${me.name} swaps a ${tb.number} and a ${ta.number}.`, me.id);
      return;
    }
    case 'harvest':
    case 'deepShaft': {
      const r: Resource = card === 'harvest' ? 'grain' : 'ore';
      spend();
      const n = Math.min(2 * touchedTiles(s, me.id, card === 'harvest' ? 'field' : 'mountain'), s.bank[r]);
      s.bank[r] -= n;
      me.hand[r] += n;
      c.log(`${me.name} takes ${n} ${r}.`, me.id);
      return;
    }
    case 'remedy': {
      const v = action.vertex ?? fail('Pick a Village to upgrade');
      if (!c.legalTownSpots().includes(v)) fail('Pick one of your Villages');
      c.pay({ ore: 2, grain: 1 }); // fails before the card is spent if you can't
      spend();
      c.upgradeToTown(v);
      return;
    }
    case 'pathfinders':
      spend();
      s.freeRoads = Math.min(2, me.roadsLeft);
      if (s.freeRoads > 0 && c.legalRoadSpots().length) c.setPhase('roadBuilding');
      else s.freeRoads = 0;
      return;
    case 'forge': {
      const vs = action.vertices ?? fail('Pick up to 2 wardens');
      if (!vs.length || new Set(vs).size !== vs.length) fail('Pick 1 or 2 different wardens');
      // Promote one at a time so the piece limits are checked as they change.
      const before = structuredClone(f.wardens);
      for (const v of vs) {
        const blocked = promoteBlocker(s, me.id, v);
        if (blocked) {
          f.wardens = before;
          fail(blocked);
        }
        const w = f.wardens[v];
        w.rank = (w.rank + 1) as WardenRank;
        w.promotedTurn = s.turnNumber;
      }
      spend();
      return;
    }
    case 'exchange': {
      spend();
      // Each opponent with goods picks the good they give, in seat order.
      askEach(s, c, { kind: 'exchange', by: me.id, queue: seatOrder().filter((p) => mostHeld(p, GOODS)).map((p) => p.id), resource: action.resource ?? null });
      return;
    }
    case 'broker':
    case 'informant': {
      const victim = byId(s, action.victim ?? fail('Pick an opponent'));
      if (victim.id === me.id) fail('Pick an opponent');
      if (card === 'broker') {
        if (publicPointsOf(s, victim.id) <= publicPointsOf(s, me.id)) fail('Pick a player with more points than you');
        if (!pool(victim).length) fail('That player has no cards');
      } else if (!cardsOf(victim).length) fail('That player holds no Guild cards');
      spend();
      f.cardPick = { card, by: me.id, victim: victim.id };
      c.setPhase('cardPick');
      return;
    }
    case 'caravan': {
      const pick = action.pick ?? fail('Pick a resource or good');
      spend();
      f.turnEffects = { ...f.turnEffects, caravan: pick };
      c.log(`${me.name} trades ${pick} 2 for 1 this turn.`, me.id);
      return;
    }
    case 'trader': {
      const t = action.tile ?? fail('Pick a tile for the Trader');
      if (!traderTiles(s, me.id).includes(t)) fail('Put the Trader on a land tile next to your buildings');
      spend();
      const from = f.trader && f.trader.owner !== me.id ? byId(s, f.trader.owner) : null;
      f.trader = { owner: me.id, tile: t };
      c.log(from ? `${me.name} takes the Trader from ${from.name}.` : `${me.name} places the Trader.`, me.id);
      return;
    }
    case 'demand': {
      const r = action.resource ?? fail('Name a resource');
      spend();
      let got = 0;
      for (const p of others) {
        const n = Math.min(2, p.hand[r]);
        move(p, me, r, n);
        got += n;
      }
      c.log(`${me.name} demands ${r} and gets ${got}.`, me.id);
      return;
    }
    case 'scarcity': {
      const g: Good = action.good ?? fail('Name a good');
      spend();
      let got = 0;
      for (const p of others)
        if (p.frontier!.goods[g] > 0) {
          move(p, me, g);
          got++;
        }
      c.log(`${me.name} gets ${got} ${g}.`, me.id);
      return;
    }
    case 'magistrate': {
      const t = action.tile ?? fail('Pick a tile for the Robber');
      if (!c.legalRaiderTiles().includes(t)) fail('The Robber cannot go there');
      spend();
      s.raiderTile = t;
      const victims = new Set<string>();
      for (const v of s.board.tiles[t].vertices) {
        const b = s.buildings[v];
        if (b && b.owner !== me.id) victims.add(b.owner);
      }
      for (const id of victims) {
        const p = byId(s, id);
        const cards = pool(p);
        if (!cards.length) continue;
        move(p, me, cards[c.rng.int(cards.length)]);
        c.log(`${me.name} takes a card from ${p.name}.`, me.id);
      }
      return;
    }
    case 'defector': {
      const victim = byId(s, action.victim ?? fail('Pick an opponent'));
      if (victim.id === me.id) fail('Pick an opponent');
      if (defectorWarden(s, victim.id) === null) fail('That player has no wardens');
      spend();
      // The victim picks which warden to give up; then you may place one of that rank.
      askEach(s, c, { kind: 'defector', by: me.id, queue: [victim.id] });
      return;
    }
    case 'envoy': {
      const e = action.edge ?? fail('Pick a road');
      if (!openRoads(s).includes(e)) fail('Pick a road with an open end');
      const owner = byId(s, s.roads[e]);
      const rebuild = owner.id === me.id ? (action.rebuild ?? null) : null;
      spend();
      delete s.roads[e];
      owner.roadsLeft++;
      c.log(`${me.name} removes a road of ${owner.name}'s.`, me.id);
      if (rebuild !== null) {
        if (rebuild === e || !c.legalRoadSpots().includes(rebuild)) fail('You cannot put the road there');
        s.roads[rebuild] = me.id;
        me.roadsLeft--;
        c.uncoverFog(rebuild);
      }
      c.updateGrandRoute();
      return;
    }
    case 'scheme': {
      const v = action.vertex ?? fail("Pick a rival's warden");
      if (!schemeTargets(s, me.id).includes(v)) fail("Pick a rival's warden next to your roads");
      spend();
      const w = f.wardens[v];
      const owner = byId(s, w.owner);
      delete f.wardens[v];
      f.displaced = { owner: w.owner, rank: w.rank, active: w.active, activatedTurn: w.activatedTurn };
      if (wardenSpots(s, w.owner).length) c.setPhase('pushRelocate');
      else {
        f.displaced = null;
        c.log(`${owner.name}'s warden has nowhere to go and leaves the board.`);
      }
      c.updateGrandRoute();
      return;
    }
    case 'unrest': {
      spend();
      const mine = publicPointsOf(s, me.id);
      const hit = seatOrder().filter((p) => publicPointsOf(s, p.id) >= mine && Math.floor(handSize(p) / 2) > 0);
      askEach(s, c, { kind: 'unrest', by: me.id, queue: hit.map((p) => p.id) });
      return;
    }
    case 'muster': {
      spend();
      for (const [, w] of wardensOf(s, me.id))
        if (!w.active) {
          w.active = true;
          w.activatedTurn = s.turnNumber;
        }
      return;
    }
    case 'feast': {
      spend();
      const mine = publicPointsOf(s, me.id);
      const richer = seatOrder().filter((p) => publicPointsOf(s, p.id) > mine && pool(p).length > 0);
      askEach(s, c, { kind: 'feast', by: me.id, queue: richer.map((p) => p.id) });
      return;
    }
    default:
      fail('That card cannot be played');
  }
}

/** Broker takes 2 of the victim's resources and goods; Informant takes 1 Guild card. */
export function pickCards(s: GameState, take: string[], c: CardCtx) {
  const f = s.frontier!;
  const pick = f.cardPick ?? fail('There is nothing to pick');
  if (pick.by !== c.me.id) fail('It is not your pick');
  const victim = byId(s, pick.victim);
  if (pick.card === 'informant') {
    if (take.length !== 1) fail('Take one card');
    const card = take[0] as GuildCardId;
    const i = cardsOf(victim).indexOf(card);
    if (i < 0) fail("They don't have that card");
    cardsOf(victim).splice(i, 1);
    (c.me.frontier!.cards ??= []).push(card);
    c.log(`${c.me.name} takes a Guild card from ${victim.name}.`, c.me.id);
  } else {
    const need = Math.min(2, pool(victim).length);
    if (take.length !== need) fail(`Take ${need} card${need === 1 ? '' : 's'}`);
    const want = take as Card[];
    const count = new Map<Card, number>();
    for (const t of want) count.set(t, (count.get(t) ?? 0) + 1);
    for (const [t, n] of count) if (![...RESOURCES, ...GOODS].includes(t as Resource) || holds(victim, t) < n) fail("They don't have those cards");
    for (const t of want) move(victim, c.me, t);
    c.log(`${c.me.name} takes ${need} cards from ${victim.name}.`, c.me.id);
  }
  f.cardPick = null;
  c.setPhase('main');
}

/** Default pick for the turn timer and bots. */
export function defaultPick(s: GameState): string[] {
  const pick = s.frontier!.cardPick!;
  const victim = byId(s, pick.victim);
  if (pick.card === 'informant') {
    const cards = cardsOf(victim);
    return [cards.reduce((a, b) => (CARD_VALUE[b] > CARD_VALUE[a] ? b : a))];
  }
  const out: Card[] = [];
  const copy = structuredClone(victim);
  for (let i = 0; i < 2; i++) {
    const c = mostHeld(copy);
    if (!c) break;
    out.push(c);
    if (isGood(c)) copy.frontier!.goods[c]--;
    else copy.hand[c]--;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Choices other players make for a card, one player at a time

/** Starts a round of answers, or skips it if nobody has to answer. */
function askEach(s: GameState, c: { setPhase: (p: GameState['phase']) => void }, choice: CardChoice) {
  if (!choice.queue.length) return;
  s.frontier!.cardChoice = choice;
  c.setPhase('cardChoice');
}

/** The tied top defenders of a held raid each pick the Guild deck they draw from. */
export function askForDecks(s: GameState, tied: Player[], c: { setPhase: (p: GameState['phase']) => void }) {
  askEach(s, c, { kind: 'deck', by: s.players[s.current].id, queue: tied.map((p) => p.id) });
}

/** How many cards this player must hand over or discard for the current choice. */
export function answerSize(s: GameState, id: string): number {
  const ch = s.frontier?.cardChoice;
  if (!ch || ch.queue[0] !== id) return 0;
  const p = byId(s, id);
  if (ch.kind === 'exchange') return 1;
  if (ch.kind === 'feast') return Math.min(2, pool(p).length);
  if (ch.kind === 'unrest') return Math.floor(handSize(p) / 2);
  return 0;
}

/** Checks that the player holds these cards (goods only for Exchange). */
function checkCards(p: Player, cards: Card[], need: number, goodsOnly: boolean) {
  if (cards.length !== need) fail(`Pick ${need} card${need === 1 ? '' : 's'}`);
  const count = new Map<Card, number>();
  for (const x of cards) count.set(x, (count.get(x) ?? 0) + 1);
  for (const [x, n] of count) {
    if (goodsOnly && !isGood(x)) fail('Pick a good');
    if (holds(p, x) < n) fail("You don't have those cards");
  }
}

export function answerCard(s: GameState, a: Extract<Action, { type: 'answerCard' }>, c: CardCtx & { continueRoll: (total: number) => void }) {
  const f = s.frontier!;
  const ch = f.cardChoice ?? fail('Nothing to answer');
  const me = c.me;
  if (ch.queue[0] !== me.id) fail('It is not your choice');
  const by = byId(s, ch.by);
  switch (ch.kind) {
    case 'exchange': {
      const cards = a.cards ?? [];
      checkCards(me, cards, 1, true);
      move(me, by, cards[0]);
      const r = ch.resource && by.hand[ch.resource] > 0 ? ch.resource : (mostHeld(by, RESOURCES) as Resource | null);
      if (r) move(by, me, r);
      c.log(`${me.name} and ${by.name} exchange cards.`, me.id);
      break;
    }
    case 'feast': {
      const cards = a.cards ?? [];
      checkCards(me, cards, answerSize(s, me.id), false);
      for (const x of cards) move(me, by, x);
      c.log(`${me.name} gives ${by.name} ${cards.length} cards.`, me.id);
      break;
    }
    case 'unrest': {
      const cards = a.cards ?? [];
      checkCards(me, cards, answerSize(s, me.id), false);
      for (const x of cards) toBank(s, me, x);
      c.log(`${me.name} discards ${cards.length} cards.`, me.id);
      break;
    }
    case 'defector': {
      const v = a.vertex ?? fail('Pick one of your wardens');
      const w = f.wardens[v];
      if (!w || w.owner !== me.id) fail('Pick one of your wardens');
      delete f.wardens[v];
      c.updateGrandRoute();
      c.log(`${me.name} loses a ${RANK_NAMES[w.rank]}.`, me.id);
      // The card's player may now place one of the same rank, if they have one left and somewhere to put it.
      if (wardenCount(s, by.id, w.rank) < 2 && wardenSpots(s, by.id).length) {
        f.cardChoice = { kind: 'defectorPlace', by: by.id, queue: [by.id], rank: w.rank };
        return;
      }
      break;
    }
    case 'defectorPlace': {
      const v = a.vertex ?? null;
      if (v !== null) {
        if (!wardenSpots(s, me.id).includes(v)) fail('Place it on an empty spot on your roads');
        f.wardens[v] = { owner: me.id, rank: ch.rank!, active: false, activatedTurn: -1, promotedTurn: -1 };
        c.updateGrandRoute();
        c.log(`${me.name} places a ${RANK_NAMES[ch.rank!]}.`, me.id);
      }
      break;
    }
    case 'deck': {
      const g = a.guild ?? fail('Pick a deck');
      const decks = f.decks!;
      if (!decks[g].length && GUILDS.some((x) => decks[x].length)) fail('That deck is empty: pick another');
      if (!drawCard(s, me, g, c)) c.log('Every Guild deck is empty.');
      break;
    }
  }
  ch.queue.shift();
  if (ch.queue.length) return;
  f.cardChoice = null;
  if (ch.kind === 'deck') {
    if (f.pendingLoss.length) return c.setPhase('raidLoss');
    const total = f.pendingRoll!;
    f.pendingRoll = null;
    c.continueRoll(total);
  } else c.setPhase('main');
}

/** A sensible answer for the turn timer and bots. */
export function defaultAnswer(s: GameState): Extract<Action, { type: 'answerCard' }> {
  const ch = s.frontier!.cardChoice!;
  const p = byId(s, ch.queue[0]);
  const giveUp = (n: number, kinds?: readonly Card[]) => {
    const copy = structuredClone(p);
    const out: Card[] = [];
    for (let i = 0; i < n; i++) {
      const x = mostHeld(copy, kinds);
      if (!x) break;
      out.push(x);
      if (isGood(x)) copy.frontier!.goods[x]--;
      else copy.hand[x]--;
    }
    return out;
  };
  switch (ch.kind) {
    case 'exchange':
      return { type: 'answerCard', cards: giveUp(1, GOODS) };
    case 'feast':
    case 'unrest':
      return { type: 'answerCard', cards: giveUp(answerSize(s, p.id)) };
    case 'defector':
      return { type: 'answerCard', vertex: defectorWarden(s, p.id) };
    case 'defectorPlace':
      return { type: 'answerCard', vertex: wardenSpots(s, p.id)[0] ?? null };
    case 'deck':
      return { type: 'answerCard', guild: tieDeckFor(s, p) };
  }
}

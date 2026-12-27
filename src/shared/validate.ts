// Checks the shape of untrusted input from the network before the engine sees it.
// Returns a fresh, normalised copy, so stray fields from a client never reach the game state.

import { GameError } from './errors';
import {
  GOODS,
  GUILDS,
  GUILD_CARDS,
  RESOURCES,
  type Action,
  type Card,
  type CardParams,
  type Good,
  type Guild,
  type GuildCardId,
  type GoodsCounts,
  type Resource,
  type ResourceCounts,
} from './types';

const bad = (what: string): never => {
  throw new GameError(`Bad action: ${what}`);
};

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export const isResource = (x: unknown): x is Resource => typeof x === 'string' && (RESOURCES as readonly string[]).includes(x);

function int(x: unknown, what: string): number {
  return Number.isInteger(x) ? (x as number) : bad(what);
}

const tradeId = (x: unknown) => int(x, 'trade');

function str(x: unknown, what: string): string {
  return typeof x === 'string' && x.length > 0 && x.length <= 100 ? x : bad(what);
}

function resource(x: unknown, what: string): Resource {
  return isResource(x) ? x : bad(what);
}

export const isCard = (x: unknown): x is Card => isResource(x) || (typeof x === 'string' && (GOODS as readonly string[]).includes(x));

function card(x: unknown, what: string): Card {
  return isCard(x) ? x : bad(what);
}

function guild(x: unknown): Guild {
  return typeof x === 'string' && (GUILDS as readonly string[]).includes(x) ? (x as Guild) : bad('guild');
}

const ALL_GUILD_CARDS = new Set<string>(GUILDS.flatMap((g) => Object.keys(GUILD_CARDS[g])));

function guildCard(x: unknown): GuildCardId {
  return typeof x === 'string' && ALL_GUILD_CARDS.has(x) ? (x as GuildCardId) : bad('guild card');
}

function good(x: unknown): Good {
  return typeof x === 'string' && (GOODS as readonly string[]).includes(x) ? (x as Good) : bad('good');
}

/** The optional choices on a playGuildCard action, each checked only for shape. */
function cardParams(a: Record<string, unknown>): CardParams {
  const out: CardParams = {};
  if (a.dice != null) {
    if (!Array.isArray(a.dice) || a.dice.length !== 2) bad('dice');
    const [w, r] = (a.dice as unknown[]).map((d) => int(d, 'die'));
    if (w < 1 || w > 6 || r < 1 || r > 6) bad('dice');
    out.dice = [w, r];
  }
  if (a.vertex !== undefined) out.vertex = a.vertex === null ? null : int(a.vertex, 'vertex');
  if (a.vertices != null) {
    if (!Array.isArray(a.vertices) || a.vertices.length > 2) bad('vertices');
    out.vertices = (a.vertices as unknown[]).map((v) => int(v, 'vertex'));
  }
  if (a.tiles != null) {
    if (!Array.isArray(a.tiles) || a.tiles.length !== 2) bad('tiles');
    const [t1, t2] = a.tiles as unknown[];
    out.tiles = [int(t1, 'tile'), int(t2, 'tile')];
  }
  if (a.tile != null) out.tile = int(a.tile, 'tile');
  if (a.resource != null) out.resource = resource(a.resource, 'resource');
  if (a.good != null) out.good = good(a.good);
  if (a.pick != null) out.pick = card(a.pick, 'card');
  if (a.victim != null) out.victim = str(a.victim, 'victim');
  if (a.edge != null) out.edge = int(a.edge, 'edge');
  if (a.rebuild !== undefined) out.rebuild = a.rebuild === null ? null : int(a.rebuild, 'edge');
  return out;
}

/** Goods counts; missing means none. */
/** Goods on either side of a player trade (Frontier), only when given. */
function tradeGoods(a: Record<string, unknown>): { giveGoods?: GoodsCounts; getGoods?: GoodsCounts } {
  return {
    ...(a.giveGoods == null ? {} : { giveGoods: goodsCounts(a.giveGoods) }),
    ...(a.getGoods == null ? {} : { getGoods: goodsCounts(a.getGoods) }),
  };
}

function goodsCounts(x: unknown): GoodsCounts {
  const src = x == null ? {} : isObject(x) ? x : bad('goods');
  const out = {} as GoodsCounts;
  for (const g of GOODS) {
    const n = (src as Record<string, unknown>)[g] ?? 0;
    if (!Number.isInteger(n) || (n as number) < 0 || (n as number) > 999) bad('goods');
    out[g] = n as number;
  }
  return out;
}

/** A full set of non-negative whole card counts, one per resource. */
export function counts(x: unknown, what = 'card counts'): ResourceCounts {
  if (!isObject(x)) bad(what);
  const out = {} as ResourceCounts;
  for (const r of RESOURCES) {
    const n = (x as Record<string, unknown>)[r] ?? 0;
    if (!Number.isInteger(n) || (n as number) < 0 || (n as number) > 999) bad(what);
    out[r] = n as number;
  }
  return out;
}

/** Validates an action from a client and returns a clean copy of it. Throws GameError if it is malformed. */
export function parseAction(input: unknown): Action {
  if (!isObject(input)) return bad('not an object');
  const a = input;
  switch (a.type) {
    case 'placeVillage':
    case 'buildVillage':
    case 'buildTown':
      return { type: a.type, vertex: int(a.vertex, 'vertex') };
    case 'placeRoad':
    case 'buildRoad':
      return { type: a.type, edge: int(a.edge, 'edge') };
    case 'moveRaider':
      return { type: a.type, tile: int(a.tile, 'tile') };
    case 'steal':
      return { type: a.type, victim: str(a.victim, 'victim') };
    case 'discard':
      return a.goods == null ? { type: a.type, cards: counts(a.cards) } : { type: a.type, cards: counts(a.cards), goods: goodsCounts(a.goods) };
    case 'playWindfall': {
      if (!Array.isArray(a.resources) || a.resources.length !== 2) return bad('2 cards of choice takes exactly 2 resources');
      return { type: a.type, resources: [resource(a.resources[0], 'resource'), resource(a.resources[1], 'resource')] };
    }
    case 'playMonopoly':
      return { type: a.type, resource: resource(a.resource, 'resource') };
    case 'bankTrade':
      return { type: a.type, give: card(a.give, 'card'), get: card(a.get, 'card') };
    case 'bankTradeMany':
      return { type: a.type, give: counts(a.give), get: counts(a.get), ...tradeGoods(a) };
    case 'offerTrade': {
      let to: string[] | null = null;
      if (a.to != null) {
        if (!Array.isArray(a.to) || a.to.length > 8) return bad('trade targets');
        to = a.to.map((id) => str(id, 'trade target'));
      }
      return { type: a.type, give: counts(a.give), get: counts(a.get), ...tradeGoods(a), to };
    }
    case 'counterTrade':
      return { type: a.type, trade: tradeId(a.trade), give: counts(a.give), get: counts(a.get), ...tradeGoods(a) };
    case 'respondTrade':
      if (a.response !== 'accept' && a.response !== 'reject') return bad('response');
      return { type: a.type, trade: tradeId(a.trade), response: a.response };
    case 'confirmTrade':
      return { type: a.type, trade: tradeId(a.trade), with: str(a.with, 'player') };
    case 'cancelTrade':
      return a.trade == null ? { type: a.type } : { type: a.type, trade: tradeId(a.trade) };
    case 'requestExtraBuild':
      if (typeof a.on !== 'boolean') return bad('on');
      return { type: a.type, on: a.on };
    case 'buildWarden':
    case 'activateWarden':
    case 'promoteWarden':
    case 'chaseRobber':
    case 'buildRampart':
    case 'loseTown':
    case 'placeCapital':
      return { type: a.type, vertex: int(a.vertex, 'vertex') };
    case 'moveWarden':
      return { type: a.type, from: int(a.from, 'vertex'), to: int(a.to, 'vertex') };
    case 'pushWarden':
      return { type: a.type, from: int(a.from, 'vertex'), target: int(a.target, 'vertex') };
    case 'relocateWarden':
      return { type: a.type, vertex: a.vertex === null ? null : int(a.vertex, 'vertex') };
    case 'buyGuildLevel':
      return { type: a.type, guild: guild(a.guild) };
    case 'takeWellspring':
    case 'takeGold':
      return { type: a.type, resource: resource(a.resource, 'resource') };
    case 'playGuildCard':
      return { type: a.type, card: guildCard(a.card), ...cardParams(a) };
    case 'discardGuildCard':
      return { type: a.type, card: guildCard(a.card) };
    case 'pickCards': {
      if (!Array.isArray(a.take) || a.take.length < 1 || a.take.length > 2) return bad('take');
      return { type: a.type, take: a.take.map((x) => str(x, 'card')) };
    }
    case 'answerCard': {
      const out: Extract<Action, { type: 'answerCard' }> = { type: a.type };
      if (a.cards != null) {
        if (!Array.isArray(a.cards) || a.cards.length > 60) return bad('cards');
        out.cards = a.cards.map((c) => card(c, 'card'));
      }
      if (a.vertex !== undefined) out.vertex = a.vertex === null ? null : int(a.vertex, 'vertex');
      if (a.guild != null) out.guild = guild(a.guild);
      return out;
    }
    case 'rollDice':
    case 'buyFortune':
    case 'playGuard':
    case 'playRoadBuilder':
    case 'endTurn':
    case 'passExtraBuild':
      return { type: a.type };
    default:
      return bad('unknown type');
  }
}

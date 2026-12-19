// Checks the shape of untrusted input from the network before the engine sees it.
// Returns a fresh, normalised copy, so stray fields from a client never reach the game state.

import { GameError } from './errors';
import { GOODS, GUILDS, RESOURCES, type Action, type Card, type Guild, type GoodsCounts, type Resource, type ResourceCounts } from './types';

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

/** Goods counts; missing means none. */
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
    case 'offerTrade': {
      let to: string[] | null = null;
      if (a.to != null) {
        if (!Array.isArray(a.to) || a.to.length > 8) return bad('trade targets');
        to = a.to.map((id) => str(id, 'trade target'));
      }
      return { type: a.type, give: counts(a.give), get: counts(a.get), to };
    }
    case 'counterTrade':
      return { type: a.type, trade: tradeId(a.trade), give: counts(a.give), get: counts(a.get) };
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
      return { type: a.type, resource: resource(a.resource, 'resource') };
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

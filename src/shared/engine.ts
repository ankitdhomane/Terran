// The Terran rules engine. Pure functions over GameState: the server owns the state and
// calls applyAction for every player action, then sends each player a filtered view.

import { generateBoard } from './board';
import { checkCustom, customDef, decodeCustom, generateCustomBoard } from './customMap';
import { MAPS, fogTiles, mapAllows, mapsFor, suggestedMap } from './maps';
import { GameError } from './errors';
import { Rng } from './rng';
import {
  type Board,
  COSTS,
  PLAYER_COLORS,
  RESOURCES,
  TERRAIN_RESOURCE,
  countTotal,
  emptyCounts,
  type Action,
  type Card,
  type FortuneType,
  type Guild,
  type GameSettings,
  type GameState,
  type MapId,
  type TerrainType,
  type Vertex,
  type Player,
  type Resource,
  type ResourceCounts,
  type TradeOffer,
  type TradeTerms,
  type GoodsCounts,
  countGoods,
  emptyPlayerStats,
  statsOf,
  GOODS,
  emptyGoods,
  isGood,
  MODE_MAX_PLAYERS,
  GUILD_HAND_LIMIT,
} from './types';
import { parseAction } from './validate';
import {
  capitalSpots,
  mustPlaceCapitalFirst,
  applyFrontierAction,
  blockedFor,
  cardPool,
  cardRateBonus,
  publicPoints as frontierPublicPoints,
  defaultFrontierAction,
  discardLimitFor,
  frontierActors,
  goodRate,
  handSize,
  hasRuined,
  isFrontier,
  isFrontierAction,
  newFrontierState,
  newPlayerFrontier,
  produceFrontier,
  resolveRaid,
  robberLocked,
  rollOmen,
  settleWellspring,
  wardenAt,
  wellspringFor,
} from './frontier';
import {
  cardsOf,
  cheapestCard,
  defaultPick,
  discardCard,
  answerCard,
  CARD_GUILD,
  askForDecks,
  defaultAnswer,
  drawForOmen,
  pickCards,
  playGuildCard,
  settleCardDiscards,
} from './guildCards';

export { GameError };
const fail = (msg: string): never => {
  throw new GameError(msg);
};

// ---------------------------------------------------------------------------
// Game creation

export function chooseMap(settings: GameSettings, playerCount: number, rng: Rng): MapId {
  if (settings.mapId === 'auto') return suggestedMap(playerCount);
  if (settings.mapId === 'random') {
    // Any map made for this many players.
    const fits = mapsFor(playerCount, settings.mode);
    return fits.length ? fits[rng.int(fits.length)] : suggestedMap(playerCount);
  }
  return settings.mapId === 'custom' ? suggestedMap(playerCount) : settings.mapId;
}

export function createGame(
  people: { id: string; name: string }[],
  settings: GameSettings,
  seed: number,
  now = Date.now(),
  reuseBoard?: Board,
  /** Balanced dice left over from the room's last game, so the shoe carries on across games. */
  diceShoe?: number[],
): GameState {
  if (people.length < 2 || people.length > 8) fail('Terran needs 2 to 8 players');
  if (settings.mode === 'frontier' && people.length > MODE_MAX_PLAYERS.frontier)
    fail(`Frontier is for up to ${MODE_MAX_PLAYERS.frontier} players`);
  const rng = new Rng(seed);
  const custom = settings.mapId === 'custom' || reuseBoard?.mapId === 'custom' ? decodeCustom(settings.customMap) : null;
  const mapId = reuseBoard?.mapId ?? (settings.mapId === 'custom' ? 'custom' : chooseMap(settings, people.length, rng));
  if (mapId === 'custom' && (!custom || checkCustom(custom).length)) fail('That map code doesn’t work. Make it again in the map maker.');
  const def = mapId === 'custom' ? customDef(custom!) : MAPS[mapId];
  if (mapId !== 'custom' && !mapAllows(mapId, settings.mode)) fail(`${def.name} is for Classic games only`);
  // Any map takes small groups, but each has a most (8 players on a small map never ends).
  if (people.length < def.minPlayers || people.length > def.maxPlayers)
    fail(`${def.name} is for ${def.minPlayers} to ${def.maxPlayers} players`);
  // Replaying keeps the exact same tiles, numbers and harbors.
  const board = reuseBoard ? structuredClone(reuseBoard) : mapId === 'custom' ? generateCustomBoard(custom!, rng) : generateBoard(mapId, rng);
  const seats = rng.shuffle([...people]);

  const players: Player[] = seats.map((p, i) => ({
    id: p.id,
    name: p.name,
    color: PLAYER_COLORS[i],
    hand: emptyCounts(),
    fortunes: [],
    newFortunes: [],
    guardsPlayed: 0,
    villagesLeft: 5,
    townsLeft: 4,
    roadsLeft: 15,
    longestRoad: 0,
    ...(settings.mode === 'frontier' ? { frontier: newPlayerFrontier() } : {}),
  }));

  const fortuneDeck: FortuneType[] = [];
  for (const [card, n] of Object.entries(def.fortunes)) for (let i = 0; i < n; i++) fortuneDeck.push(card as FortuneType);
  rng.shuffle(fortuneDeck);

  const bank = emptyCounts();
  for (const r of RESOURCES) bank[r] = def.resourceCardsEach;

  // Fog maps: every tile drawn as `o` starts hidden. The Raider starts on a wasteland everyone can see.
  const hidden = fogTiles(def);
  const fog = hidden.length ? hidden : undefined;
  const raiderTile = board.tiles.find((t) => t.terrain === 'wasteland' && !fog?.includes(t.id))!.id;

  return {
    settings,
    board,
    players,
    current: 0,
    phase: 'setup',
    setupStep: { round: 0, expect: 'village', lastVillage: null },
    turnNumber: 0,
    dice: null,
    hasRolled: false,
    fortunePlayedThisTurn: false,
    pendingDiscards: {},
    raiderTile,
    afterRaider: 'main',
    stealCandidates: [],
    freeRoads: 0,
    extraBuilder: null,
    buildRequests: [],
    roads: {},
    buildings: {},
    bank,
    fortuneDeck,
    diceDeck: diceShoe ? [...diceShoe] : [],
    grandRoute: null,
    strongestGuard: null,
    trades: [],
    nextTradeId: 1,
    winner: null,
    log: [{ t: now, text: `New game on ${def.name} with ${players.length} players.` }],
    rng: rng.state,
    phaseStartedAt: now,
    stats: {
      dice: Array(13).fill(0),
      players: Object.fromEntries(players.map((p) => [p.id, emptyPlayerStats()])),
      startedAt: now,
      endedAt: null,
    },
    ...(settings.mode === 'frontier' ? { frontier: newFrontierState(players.length, rng) } : {}),
    ...(fog ? { fog, startFog: [...fog] } : {}),
  };
}

// ---------------------------------------------------------------------------
// Fog and gold

export const inFog = (s: GameState, tile: number) => !!s.fog?.includes(tile);

/** The fogged tiles a road on this edge would uncover: those beside it, then those that only touch one of its ends. */
export function fogAtRoad(s: GameState, edge: number): number[] {
  if (!s.fog?.length) return [];
  const { a, b, tiles } = s.board.edges[edge];
  const touching = new Set([...tiles, ...s.board.vertices[a].tiles, ...s.board.vertices[b].tiles]);
  return [...touching].filter((t) => inFog(s, t));
}

/** A road uncovers every fogged tile it touches, by edge or corner. The builder gets one card from each new tile. */
function uncoverFog(s: GameState, p: Player, edge: number, now: number) {
  for (const t of fogAtRoad(s, edge)) {
    s.fog = s.fog!.filter((x) => x !== t);
    statsOf(s, p.id).uncovered = (statsOf(s, p.id).uncovered ?? 0) + 1;
    const tile = s.board.tiles[t];
    const r = TERRAIN_RESOURCE[tile.terrain];
    const name = TERRAIN_NAME[tile.terrain];
    const num = tile.number === null ? '' : ` (${tile.number})`;
    if (tile.terrain === 'gold') {
      addGold(s, p.id, 1);
      log(s, now, `${p.name} uncovers ${name}${num} and picks a card of their choice.`, p.id);
    } else if (r && fromBank(s, p, r, 1)) log(s, now, `${p.name} uncovers ${name}${num} and finds 1 ${r}.`, p.id);
    else log(s, now, `${p.name} uncovers ${name}${num}.`, p.id);
  }
}

const TERRAIN_NAME: Record<TerrainType, string> = {
  forest: 'a forest',
  hills: 'hills',
  pasture: 'a pasture',
  field: 'a field',
  mountain: 'a mountain',
  wasteland: 'a wasteland',
  gold: 'a gold field',
};

function addGold(s: GameState, id: string, n: number) {
  s.pendingGold ??= {};
  s.pendingGold[id] = (s.pendingGold[id] ?? 0) + n;
}

/** The resource the bank holds most of: what Gold gives when a player runs out of time. */
const bankFavourite = (s: GameState) => RESOURCES.reduce((a, b) => (s.bank[b] > s.bank[a] ? b : a));

/** Takes one Gold card for a player. Returns false when the bank is empty (the pick is dropped). */
function takeGold(s: GameState, p: Player, r: Resource, now: number) {
  const left = (s.pendingGold?.[p.id] ?? 1) - 1;
  if (left > 0) s.pendingGold![p.id] = left;
  else delete s.pendingGold?.[p.id];
  const why = s.catchUp === p.id ? 'as their catch-up card' : 'from Gold';
  if (left <= 0 && s.catchUp === p.id) s.catchUp = null;
  if (!RESOURCES.some((x) => s.bank[x] > 0)) {
    log(s, now, `The bank is empty, so ${why === 'from Gold' ? 'Gold' : 'the catch-up card'} gives nothing.`);
    return;
  }
  if (s.bank[r] < 1) fail(`The bank has no ${r} left`);
  fromBank(s, p, r, 1);
  log(s, now, `${p.name} takes 1 ${r} ${why}.`, p.id);
}

/** Anyone who hasn't picked their Gold cards by the next roll gets what the bank holds most of. */
function settleGold(s: GameState, now: number) {
  for (const [id, n] of Object.entries(s.pendingGold ?? {}))
    for (let i = 0; i < n; i++) takeGold(s, playerById(s, id)!, bankFavourite(s), now);
  s.pendingGold = {};
}


// ---------------------------------------------------------------------------
// Queries

export const playerById = (s: GameState, id: string) => s.players.find((p) => p.id === id);
export const currentPlayer = (s: GameState) => s.players[s.current];

export const publicPoints = frontierPublicPoints;

export function totalPoints(s: GameState, id: string): number {
  const p = playerById(s, id)!;
  const hidden = [...p.fortunes, ...p.newFortunes].filter((f) => f === 'victoryPoint').length;
  return publicPoints(s, id) + hidden;
}

function isFree(s: GameState, vertex: number) {
  return !s.buildings[vertex] && !wardenAt(s, vertex) && s.board.vertices[vertex].neighbors.every((n) => !s.buildings[n]);
}

export function legalVillageSpots(s: GameState, id: string): number[] {
  const p = playerById(s, id);
  if (!p || p.villagesLeft <= 0) return [];
  const setup = s.phase === 'setup';
  // Fog maps (Ankit's rule): an opening Village sits only on tiles that were in view when the game
  // started, never touching fog or a tile some opening road has uncovered since. It has to touch a tile that produces.
  const startFog = s.fog ? new Set(s.startFog ?? (s.board.mapId === 'custom' ? [] : fogTiles(MAPS[s.board.mapId]))) : null;
  const seen = (v: Vertex) =>
    !startFog ||
    (v.tiles.some((t) => s.board.tiles[t].number !== null) && v.tiles.every((t) => !startFog.has(t)));
  // Only if the clear spots run out (Mistwood with 7-8 players can fill its forest), an opening Village
  // may also sit at the edge of fog that is still covered, as long as it touches a visible tile that produces.
  const edgeOfFog = (v: Vertex) =>
    !!startFog &&
    v.tiles.some((t) => !startFog.has(t) && s.board.tiles[t].number !== null) &&
    v.tiles.every((t) => !startFog.has(t) || inFog(s, t));
  const free = s.board.vertices.filter((v) => isFree(s, v.id));
  if (!setup) return free.filter((v) => v.edges.some((e) => s.roads[e] === id)).map((v) => v.id);
  const clear = free.filter(seen);
  return (clear.length ? clear : free.filter(edgeOfFog)).map((v) => v.id);
}

export function legalTownSpots(s: GameState, id: string): number[] {
  const p = playerById(s, id);
  if (!p || p.townsLeft <= 0) return [];
  // Frontier: a ruined town has to be rebuilt before any other town.
  const kind = hasRuined(s, id) ? 'ruined' : 'village';
  return Object.entries(s.buildings)
    .filter(([, b]) => b.owner === id && b.kind === kind)
    .map(([v]) => Number(v));
}

export function legalRoadSpots(s: GameState, id: string): number[] {
  const p = playerById(s, id);
  if (!p || p.roadsLeft <= 0) return [];
  if (s.phase === 'setup') {
    const v = s.setupStep?.lastVillage;
    if (v == null) return [];
    return s.board.vertices[v].edges.filter((e) => s.roads[e] === undefined);
  }
  const touches = (vertex: number, viaEdge: number) => {
    const b = s.buildings[vertex];
    if (b) return b.owner === id;
    if (blockedFor(s, vertex, id)) return false; // a rival warden stops roads too
    return s.board.vertices[vertex].edges.some((e) => e !== viaEdge && s.roads[e] === id);
  };
  return s.board.edges
    .filter((e) => s.roads[e.id] === undefined && (touches(e.a, e.id) || touches(e.b, e.id)))
    .map((e) => e.id);
}

export function legalRaiderTiles(s: GameState): number[] {
  const me = currentPlayer(s).id;
  const all = s.board.tiles.map((t) => t.id).filter((t) => t !== s.raiderTile && !inFog(s, t));
  if (!s.settings.friendlyRaider) return all;
  const protectedIds = new Set(s.players.filter((p) => p.id !== me && publicPoints(s, p.id) <= 2).map((p) => p.id));
  const ok = all.filter((t) =>
    s.board.tiles[t].vertices.every((v) => !s.buildings[v] || !protectedIds.has(s.buildings[v].owner)),
  );
  return ok.length ? ok : all;
}

/** What it costs to trade a card away to the bank, with harbors, Counting House, Caravan and the Trader. */
export function tradeRate(s: GameState, id: string, c: Card): number {
  return isGood(c) ? goodRate(s, id, c) : Math.min(bankRate(s, id, c), cardRateBonus(s, id, c) ?? 4);
}

/**
 * How many cards the bank hands back for these, each card at its own rate.
 * Null when some card isn't given in full lots (say 3 timber at 2:1).
 */
export function bankCardsFor(give: Partial<Record<Card, number>>, rateOf: (c: Card) => number): number | null {
  let n = 0;
  for (const c of [...RESOURCES, ...GOODS]) {
    if (!give[c]) continue; // Classic has no rate for goods
    const lots = give[c] / rateOf(c);
    if (!Number.isInteger(lots)) return null;
    n += lots;
  }
  return n;
}

export function bankRate(s: GameState, id: string, r: Resource): number {
  let rate = 4;
  for (const [v, b] of Object.entries(s.buildings)) {
    if (b.owner !== id) continue;
    const h = s.board.vertices[Number(v)].harbor;
    if (h === null) continue;
    const harbor = s.board.harbors[h];
    if (harbor.resource === r) rate = Math.min(rate, 2);
    else if (harbor.resource === null) rate = Math.min(rate, 3);
  }
  return rate;
}

/** Players who are expected to act right now (used for UI hints and the turn timer). */
export function actingPlayers(s: GameState): string[] {
  if (s.phase === 'ended') return [];
  if (s.phase === 'discard') return Object.keys(s.pendingDiscards);
  if (s.phase === 'extraBuild' && s.extraBuilder !== null) return [s.players[s.extraBuilder].id];
  return frontierActors(s) ?? [currentPlayer(s).id];
}

/** Longest continuous road for a player; opponents' buildings break a road. */
export function longestRoadFor(s: GameState, id: string): number {
  const mine = Object.entries(s.roads)
    .filter(([, o]) => o === id)
    .map(([e]) => Number(e));
  if (!mine.length) return 0;
  const mineSet = new Set(mine);
  const blocked = (v: number) => blockedFor(s, v, id);
  let best = 0;
  const used = new Set<number>();
  const walk = (vertex: number, length: number) => {
    best = Math.max(best, length);
    if (blocked(vertex)) return;
    for (const e of s.board.vertices[vertex].edges) {
      if (!mineSet.has(e) || used.has(e)) continue;
      used.add(e);
      const edge = s.board.edges[e];
      walk(edge.a === vertex ? edge.b : edge.a, length + 1);
      used.delete(e);
    }
  };
  for (const e of mine) {
    const edge = s.board.edges[e];
    for (const start of [edge.a, edge.b]) {
      used.add(e);
      walk(start, 1);
      used.delete(e);
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Internal helpers

function log(s: GameState, now: number, text: string, player?: string) {
  s.log.push({ t: now, player, text });
  if (s.log.length > 200) s.log.splice(0, s.log.length - 200);
}

function canAfford(p: Player, cost: Partial<ResourceCounts>) {
  return RESOURCES.every((r) => p.hand[r] >= (cost[r] ?? 0));
}

function pay(s: GameState, p: Player, cost: Partial<ResourceCounts>) {
  if (!canAfford(p, cost)) fail('Not enough resources');
  for (const r of RESOURCES) {
    p.hand[r] -= cost[r] ?? 0;
    s.bank[r] += cost[r] ?? 0;
  }
}

function fromBank(s: GameState, p: Player, r: Resource, n: number) {
  const give = Math.min(n, s.bank[r]);
  s.bank[r] -= give;
  p.hand[r] += give;
  return give;
}

function produce(s: GameState, roll: number, now: number) {
  const owed: Record<Resource, Map<string, number>> = {
    timber: new Map(),
    clay: new Map(),
    wool: new Map(),
    grain: new Map(),
    ore: new Map(),
  };
  const gold: Record<string, number> = {};
  for (const tile of s.board.tiles) {
    if (tile.number !== roll || inFog(s, tile.id)) continue;
    const r = TERRAIN_RESOURCE[tile.terrain];
    if (!r && tile.terrain !== 'gold') continue;
    if (tile.id === s.raiderTile) {
      for (const v of tile.vertices) {
        const b = s.buildings[v];
        if (b) statsOf(s, b.owner).blocked += b.kind === 'town' ? 2 : 1;
      }
      continue;
    }
    for (const v of tile.vertices) {
      const b = s.buildings[v];
      if (!b) continue;
      const n = b.kind === 'town' ? 2 : 1;
      if (r) owed[r].set(b.owner, (owed[r].get(b.owner) ?? 0) + n);
      else gold[b.owner] = (gold[b.owner] ?? 0) + n;
    }
  }
  for (const [id, n] of Object.entries(gold)) {
    addGold(s, id, n);
    log(s, now, `${playerById(s, id)!.name} strikes Gold: ${n} card${n > 1 ? 's' : ''} of their choice.`, id);
  }
  const gains: string[] = [];
  for (const r of RESOURCES) {
    const total = [...owed[r].values()].reduce((a, b) => a + b, 0);
    if (!total) continue;
    if (total > s.bank[r] && owed[r].size > 1) {
      log(s, now, `The bank is short of ${r}, so nobody gets any.`);
      continue;
    }
    for (const [id, n] of owed[r]) {
      const got = fromBank(s, playerById(s, id)!, r, n);
      statsOf(s, id).produced[r] += got;
      if (got) gains.push(`${playerById(s, id)!.name} +${got} ${r}`);
    }
  }
  if (gains.length) log(s, now, gains.join(', '));
}

function updateGrandRoute(s: GameState, now: number) {
  for (const p of s.players) p.longestRoad = longestRoadFor(s, p.id);
  const best = Math.max(...s.players.map((p) => p.longestRoad));
  const holder = s.grandRoute ? playerById(s, s.grandRoute)! : null;
  if (holder && holder.longestRoad === best && best >= 5) return;
  const leaders = s.players.filter((p) => p.longestRoad === best);
  const next = best >= 5 && leaders.length === 1 ? leaders[0].id : null;
  if (next !== s.grandRoute) {
    s.grandRoute = next;
    log(s, now, next ? `${playerById(s, next)!.name} takes the Grand Route (${best}).` : 'Nobody holds the Grand Route now.');
  }
}

function updateStrongestGuard(s: GameState, p: Player, now: number) {
  if (p.guardsPlayed < 3 || s.strongestGuard === p.id) return;
  const holder = s.strongestGuard ? playerById(s, s.strongestGuard)! : null;
  if (!holder || p.guardsPlayed > holder.guardsPlayed) {
    s.strongestGuard = p.id;
    log(s, now, `${p.name} takes Most Robbers.`);
  }
}

function checkWin(s: GameState, now: number) {
  // Opening placement is not anyone's turn: a Frontier Village + Town is already 3 points.
  if (s.phase === 'ended' || s.phase === 'setup') return;
  const p = currentPlayer(s);
  if (totalPoints(s, p.id) >= s.settings.pointsToWin) {
    s.phase = 'ended';
    s.winner = p.id;
    s.trades = [];
    statsOf(s, p.id);
    s.stats.endedAt = now;
    log(s, now, `${p.name} wins with ${totalPoints(s, p.id)} points!`);
  }
}

function setPhase(s: GameState, phase: GameState['phase'], now: number) {
  s.phase = phase;
  s.phaseStartedAt = now;
}

/** How long players get to answer a trade offer before they count as declining. */
export const TRADE_ANSWER_MS = 10_000;
/** Most offers one player can have open at once. */
export const MAX_OPEN_TRADES = 5;

/** An open offer that `playerId` can answer. */
function openTrade(s: GameState, id: number, playerId: string): TradeOffer {
  const t = s.trades.find((x) => x.id === id) ?? fail('That offer is closed');
  if (t.from === playerId) fail('You made this offer');
  if (t.to && !t.to.includes(playerId)) fail('This offer is not for you');
  return t;
}

function tradeTargets(s: GameState, t: TradeOffer): string[] {
  return s.players.filter((p) => p.id !== t.from && (!t.to || t.to.includes(p.id))).map((p) => p.id);
}

/** Offers that everyone has declined close themselves. */
function closeDeclinedTrades(s: GameState, now: number) {
  const before = s.trades.length;
  s.trades = s.trades.filter((t) => !tradeTargets(s, t).every((id) => t.responses[id] === 'reject'));
  if (s.trades.length < before) log(s, now, before - s.trades.length > 1 ? 'Trade offers closed: everyone declined.' : 'Trade offer closed: everyone declined.');
}

/** Players who haven't answered an offer in time count as declining. Mutates `s`; returns whether anything changed. */
function expireTrades(s: GameState, now: number): boolean {
  let changed = false;
  for (const t of s.trades ?? []) {
    if (now < t.expiresAt) continue;
    for (const id of tradeTargets(s, t))
      if (!t.responses[id]) {
        t.responses[id] = 'reject';
        changed = true;
      }
  }
  if (changed) closeDeclinedTrades(s, now);
  return changed;
}

/** The next moment an open offer times out, if any player still has to answer one. */
export function nextTradeDeadline(s: GameState): number | null {
  let next: number | null = null;
  for (const t of s.trades ?? [])
    if (tradeTargets(s, t).some((id) => !t.responses[id]) && (next === null || t.expiresAt < next)) next = t.expiresAt;
  return next;
}

/** Applies trade time-outs. Returns the same state object when nothing timed out. */
export function tickTrades(state: GameState, now = Date.now()): GameState {
  if (nextTradeDeadline(state) === null || nextTradeDeadline(state)! > now) return state;
  const s = structuredClone(state);
  expireTrades(s, now);
  return s;
}

/** The special build phase is on with 5+ players when the host left the setting on. */
export function specialBuildOn(s: Pick<GameState, 'settings' | 'players'>): boolean {
  return s.settings.extraBuildPhase && s.players.length >= 5;
}

/** While another player's turn is running, you can raise your flag to build when it ends. */
export const FLAG_PHASES: GameState['phase'][] = ['roll', 'discard', 'moveRaider', 'steal', 'roadBuilding', 'main'];

/** The next player after seat `from` (in turn order, stopping before the current player) who raised their flag. */
function nextRequester(s: GameState, from: number): number | null {
  if (!specialBuildOn(s)) return null;
  const n = s.players.length;
  for (let i = (from + 1) % n; i !== s.current; i = (i + 1) % n) if ((s.buildRequests ?? []).includes(s.players[i].id)) return i;
  return null;
}

function startTurn(s: GameState, index: number, now: number) {
  s.current = index;
  s.turnNumber += 1;
  s.dice = null;
  s.hasRolled = false;
  s.fortunePlayedThisTurn = false;
  s.extraBuilder = null;
  s.buildRequests = [];
  s.trades = [];
  if (s.frontier) s.frontier.turnEffects = {};
  // Cards bought since your last turn (on your own turn or in the extra build phase) become playable now.
  const p = s.players[index];
  p.fortunes.push(...p.newFortunes);
  p.newFortunes = [];
  setPhase(s, 'roll', now);
  checkWin(s, now); // points earned during the extra build phase count from the start of your turn
}

/**
 * Balanced dice deal from a "shoe" of several shuffled sets of all 36 pairs, so rolls even out over a few games
 * instead of exactly within one. A random chunk at the bottom of each shoe is never dealt (like a casino cut card),
 * so nobody can count down to the rolls that must still come, and any one game can lean a little one way.
 */
export const DICE_SETS = 3;
const DICE_CUT_MIN = 18; // fewest pairs left undealt in a shoe (of 108)
const DICE_CUT_MAX = 36; // most pairs left undealt

export function freshDiceShoe(rng: Rng): number[] {
  const shoe: number[] = [];
  for (let k = 0; k < DICE_SETS; k++) for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) shoe.push(a * 10 + b);
  rng.shuffle(shoe);
  // Dealt with pop(), so the cut comes off the front: those pairs are simply never rolled.
  shoe.splice(0, DICE_CUT_MIN + rng.int(DICE_CUT_MAX - DICE_CUT_MIN + 1));
  return shoe;
}

function rollTwo(s: GameState, rng: Rng): [number, number] {
  if (!s.settings.balancedDice) return [rng.int(6) + 1, rng.int(6) + 1];
  if (s.diceDeck.length === 0) s.diceDeck = freshDiceShoe(rng);
  const c = s.diceDeck.pop()!;
  return [Math.floor(c / 10), c % 10];
}

function beginRaider(s: GameState, after: 'roll' | 'main', now: number) {
  s.afterRaider = after;
  setPhase(s, 'moveRaider', now);
}

function stealFrom(s: GameState, victimId: string, rng: Rng, now: number) {
  const thief = currentPlayer(s);
  const victim = playerById(s, victimId)!;
  const pool = cardPool(victim);
  if (pool.length) {
    const r = pool[rng.int(pool.length)];
    if (isGood(r)) {
      victim.frontier!.goods[r]--;
      thief.frontier!.goods[r]++;
    } else {
      victim.hand[r]--;
      thief.hand[r]++;
    }
    statsOf(s, thief.id).stole++;
    statsOf(s, victim.id).robbedOf++;
    log(s, now, `${thief.name} steals a card from ${victim.name}.`);
  }
  s.stealCandidates = [];
  setPhase(s, s.afterRaider, now);
}

function placeBuilding(s: GameState, p: Player, vertex: number, now: number) {
  s.buildings[vertex] = { owner: p.id, kind: 'village' };
  p.villagesLeft--;
  updateGrandRoute(s, now); // a new village can cut someone's road
}

function placeRoad(s: GameState, p: Player, edge: number, now: number) {
  s.roads[edge] = p.id;
  p.roadsLeft--;
  updateGrandRoute(s, now);
  uncoverFog(s, p, edge, now);
}

const goodsOf = (g?: GoodsCounts) => g ?? emptyGoods();

/** Whether a player holds these goods (Frontier). */
function hasGoods(p: Player, g?: GoodsCounts) {
  return !g || GOODS.every((k) => (p.frontier?.goods[k] ?? 0) >= g[k]);
}

/** A deal's terms, keeping goods only when there are some. */
function tradeTerms(t: TradeTerms): TradeTerms {
  const out: TradeTerms = { give: t.give, get: t.get };
  if (t.giveGoods && countGoods(t.giveGoods)) out.giveGoods = t.giveGoods;
  if (t.getGoods && countGoods(t.getGoods)) out.getGoods = t.getGoods;
  return out;
}

function checkTradeTerms(s: GameState, t: TradeTerms) {
  const giveGoods = goodsOf(t.giveGoods);
  const getGoods = goodsOf(t.getGoods);
  if ((countGoods(giveGoods) || countGoods(getGoods)) && !isFrontier(s)) fail('Goods are only in Frontier games');
  if (!(countTotal(t.give) + countGoods(giveGoods)) || !(countTotal(t.get) + countGoods(getGoods))) fail('A trade needs cards on both sides');
  if (RESOURCES.some((r) => t.give[r] > 0 && t.get[r] > 0) || GOODS.some((g) => giveGoods[g] > 0 && getGoods[g] > 0))
    fail("You can't give and get the same card in one trade");
}

/** Swaps cards with the bank at the player's rates. Every check comes before any card moves. */
function tradeWithBank(s: GameState, me: Player, give: Partial<Record<Card, number>>, get: Partial<Record<Card, number>>, now: number) {
  const all: Card[] = [...RESOURCES, ...GOODS];
  const gives = all.filter((c) => give[c]);
  const gets = all.filter((c) => get[c]);
  if (!me.frontier && [...gives, ...gets].some(isGood)) fail('Goods are a Frontier rule');
  for (const c of gives) {
    const have = isGood(c) ? me.frontier!.goods[c] : me.hand[c];
    if (have < give[c]!) fail(`You need ${give[c]} ${c}`);
  }
  const due = bankCardsFor(give, (c) => tradeRate(s, me.id, c));
  if (due === null) fail(`The bank takes ${gives.map((c) => `${c} ${tradeRate(s, me.id, c)}:1`).join(', ')}`);
  const wanted = gets.reduce((n, c) => n + get[c]!, 0);
  if (due !== wanted) fail(`The bank gives ${due} card${due === 1 ? '' : 's'} for that`);
  for (const c of gets) {
    const left = isGood(c) ? s.frontier!.goodsBank[c] : s.bank[c];
    if (left < get[c]!) fail(left ? `The bank has only ${left} ${c} left` : `The bank has no ${c} left`);
  }
  const move = (c: Card, n: number) => {
    if (isGood(c)) {
      me.frontier!.goods[c] += n;
      s.frontier!.goodsBank[c] -= n;
    } else {
      me.hand[c] += n;
      s.bank[c] -= n;
    }
  };
  for (const c of gives) move(c, -give[c]!);
  for (const c of gets) move(c, get[c]!);
  // Each card taken counts as one trade, the same as making them one by one.
  statsOf(s, me.id).bankTrades += wanted;
  statsOf(s, me.id).cardsToBank += gives.reduce((n, c) => n + give[c]!, 0);
  const list = (cs: Card[], n: Partial<Record<Card, number>>) => cs.map((c) => `${n[c]} ${c}`).join(' + ');
  log(s, now, `${me.name} trades ${list(gives, give)} with the bank for ${list(gets, get)}.`, me.id);
}

/** After the dice (and any raid): discards and the Robber on a 7, production otherwise. */
function continueRoll(s: GameState, total: number, ctx: { now: number; rng: Rng; log: (t: string, p?: string) => void }) {
  const before = new Map(s.players.map((p) => [p.id, cardsHeld(s, p)]));
  rollPayouts(s, total, ctx);
  // Highlights for the results: each player's best single roll and longest dry spell.
  for (const p of s.players) {
    const st = statsOf(s, p.id);
    const got = cardsHeld(s, p) - before.get(p.id)!;
    if (total !== 7 && got > 0) {
      st.bestRoll = Math.max(st.bestRoll ?? 0, got);
      st.drought = 0;
    } else {
      st.drought = (st.drought ?? 0) + 1;
      st.longestDrought = Math.max(st.longestDrought ?? 0, st.drought);
    }
  }
}

/** Cards a player holds or is owed by Gold, goods included. */
const cardsHeld = (s: GameState, p: Player) => handSize(p) + (s.pendingGold?.[p.id] ?? 0);

function rollPayouts(s: GameState, total: number, ctx: { now: number; rng: Rng; log: (t: string, p?: string) => void }) {
  const now = ctx.now;
  if (total === 7) {
    s.pendingDiscards = {};
    for (const p of s.players) {
      const held = handSize(p);
      if (held > discardLimitFor(s, p.id)) s.pendingDiscards[p.id] = Math.floor(held / 2);
    }
    s.afterRaider = 'main';
    if (Object.keys(s.pendingDiscards).length) setPhase(s, 'discard', now);
    else afterDiscards(s, ctx);
  } else if (isFrontier(s)) {
    const emptyHanded = produceFrontier(
      s,
      total,
      ctx,
      (id, r, n) => (statsOf(s, id).produced[r] += n),
      (id, n) => (statsOf(s, id).blocked += n),
      (id, n) => addGold(s, id, n),
    );
    s.frontier!.pendingWellspring = wellspringFor(s, emptyHanded);
    setPhase(s, 'main', now); // Wellspring picks happen alongside the turn, never holding it up
  } else {
    produce(s, total, now);
    setPhase(s, 'main', now);
  }
}

/** Once everyone has discarded on a 7: the Robber moves, unless Frontier keeps it locked. */
function afterDiscards(s: GameState, ctx: { now: number; log: (t: string, p?: string) => void }) {
  if (robberLocked(s)) {
    ctx.log('The Robber stays put until the raiders first land.');
    setPhase(s, 'main', ctx.now);
  } else setPhase(s, 'moveRaider', ctx.now);
}

// ---------------------------------------------------------------------------
// The reducer

export function applyAction(state: GameState, playerId: string, input: Action, now = Date.now()): GameState {
  const action = parseAction(input); // actions arrive from the network, so never trust their shape
  const s: GameState = structuredClone(state);
  const rng = new Rng(s.rng);
  const me = playerById(s, playerId) ?? fail('You are not in this game');
  if (mustPlaceCapitalFirst(s, playerId, action)) fail('Pick a Town for your Capital first');
  s.trades ??= [];
  expireTrades(s, now);
  const isCurrent = currentPlayer(s).id === playerId;
  const requireTurn = () => {
    if (!isCurrent) fail('It is not your turn');
  };
  const requirePhase = (...phases: GameState['phase'][]) => {
    if (!phases.includes(s.phase)) fail(`You can't do that right now`);
  };
  const canBuildNow = () => {
    if (s.phase === 'main' && isCurrent) return;
    if (s.phase === 'extraBuild' && s.extraBuilder !== null && s.players[s.extraBuilder].id === playerId) return;
    fail(`You can't build right now`);
  };
  const fctx = { now, rng, log: (text: string, player?: string) => log(s, now, text, player) };
  const playFortune = (card: FortuneType) => {
    if (s.fortunePlayedThisTurn) fail('You already played a Fortune card this turn');
    const i = me.fortunes.indexOf(card);
    if (i < 0) fail(`You don't have a playable ${card} card`);
    me.fortunes.splice(i, 1);
    s.fortunePlayedThisTurn = true;
    statsOf(s, me.id).fortunesPlayed[card]++;
  };

  /** Rolls the dice (or uses the ones Foresight picked), then the Omen die, a raid, Guild cards and production. */
  const roll = (dice: [number, number]) => {
    s.dice = dice;
    s.hasRolled = true;
    const total = dice[0] + dice[1];
    statsOf(s, me.id);
    s.stats.dice[total]++;
    statsOf(s, me.id).rolls++;
    log(s, now, `${me.name} rolls ${total}.`, me.id);
    if (Object.keys(s.pendingGold ?? {}).length) settleGold(s, now);
    if (isFrontier(s)) {
      const f = s.frontier!;
      if (f.pendingWellspring.length) settleWellspring(s, fctx);
      if (f.pendingCardDiscard?.length) settleCardDiscards(s, fctx);
      if (rollOmen(s, fctx)) {
        const tied = resolveRaid(s, fctx);
        if (tied.length && f.decks) {
          // Tied top defenders each pick a deck to draw from before the roll carries on.
          f.pendingRoll = total;
          askForDecks(s, tied, { setPhase: (phase) => setPhase(s, phase, now) });
          return;
        }
        if (f.pendingLoss.length) {
          f.pendingRoll = total;
          setPhase(s, 'raidLoss', now);
          return;
        }
      } else if (f.omen && f.omen !== 'ship') drawForOmen(s, f.omen, dice[1], fctx);
    }
    continueRoll(s, total, fctx);
  };
  const cardCtx = () => ({
    ...fctx,
    me,
    requireTurn,
    requirePhase,
    pay: (cost: Partial<ResourceCounts>) => pay(s, me, cost),
    setPhase: (phase: GameState['phase']) => setPhase(s, phase, now),
    legalRoadSpots: () => legalRoadSpots(s, me.id),
    legalTownSpots: () => legalTownSpots(s, me.id),
    legalRaiderTiles: () => legalRaiderTiles(s),
    roll,
    upgradeToTown: (v: number) => {
      if (s.buildings[v].kind === 'village') me.villagesLeft++;
      s.buildings[v] = { owner: me.id, kind: 'town' };
      me.townsLeft--;
      statsOf(s, me.id).townsBuilt++;
      log(s, now, `${me.name} upgrades to a Town.`, me.id);
    },
    updateGrandRoute: () => updateGrandRoute(s, now),
    uncoverFog: (edge: number) => uncoverFog(s, me, edge, now),
  });

  switch (action.type) {
    // ----- opening placement
    case 'placeVillage': {
      requirePhase('setup');
      requireTurn();
      if (s.setupStep!.expect !== 'village') fail('Place a road first');
      if (!legalVillageSpots(s, me.id).includes(action.vertex)) fail('You cannot build a Village there');
      placeBuilding(s, me, action.vertex, now);
      s.setupStep = { ...s.setupStep!, expect: 'road', lastVillage: action.vertex };
      if (isFrontier(s) && s.setupStep.round === 1) {
        // Frontier: the second opening placement is a Town.
        s.buildings[action.vertex] = { owner: me.id, kind: 'town' };
        me.villagesLeft++;
        me.townsLeft--;
        log(s, now, `${me.name} places a Town.`, me.id);
      } else log(s, now, `${me.name} places a Village.`, me.id);
      if (s.setupStep.round === 1) {
        for (const t of s.board.vertices[action.vertex].tiles) {
          if (inFog(s, t)) continue;
          const r = TERRAIN_RESOURCE[s.board.tiles[t].terrain];
          if (r) statsOf(s, me.id).starting += fromBank(s, me, r, 1);
          else if (s.board.tiles[t].terrain === 'gold') addGold(s, me.id, 1);
        }
      }
      break;
    }
    case 'placeRoad': {
      requirePhase('setup');
      requireTurn();
      if (s.setupStep!.expect !== 'road') fail('Place a Village first');
      if (!legalRoadSpots(s, me.id).includes(action.edge)) fail('Your road must touch the Village you just placed');
      placeRoad(s, me, action.edge, now);
      const n = s.players.length;
      const step = s.setupStep!;
      if (step.round === 0) {
        if (s.current < n - 1) s.current++;
        else step.round = 1;
      } else if (s.current > 0) {
        s.current--;
      } else {
        s.setupStep = null;
        log(s, now, 'Opening placement done. Let the game begin!');
        // With 5+ players, whoever placed their first Village last had the poorest pick: 1 card of their choice.
        if (n >= 5 && s.settings.catchUpCard) {
          const last = s.players[n - 1];
          addGold(s, last.id, 1);
          s.catchUp = last.id;
          log(s, now, `${last.name} placed last, so they get 1 card of their choice.`, last.id);
        }
        startTurn(s, 0, now);
        break;
      }
      s.setupStep = { round: step.round, expect: 'village', lastVillage: null };
      s.phaseStartedAt = now;
      break;
    }

    // ----- dice and the raider
    case 'rollDice': {
      requirePhase('roll');
      requireTurn();
      roll(rollTwo(s, rng));
      break;
    }
    case 'discard': {
      requirePhase('discard');
      const need = s.pendingDiscards[me.id] ?? fail('You do not need to discard');
      const goods = action.goods ?? emptyGoods();
      if (!me.frontier && GOODS.some((g) => goods[g] > 0)) fail('You have no goods');
      if (countTotal(action.cards) + GOODS.reduce((n, g) => n + goods[g], 0) !== need) fail(`Discard exactly ${need} cards`);
      if (!canAfford(me, action.cards)) fail('You do not have those cards');
      if (me.frontier && GOODS.some((g) => me.frontier!.goods[g] < goods[g])) fail('You do not have those goods');
      pay(s, me, action.cards);
      if (me.frontier)
        for (const g of GOODS) {
          me.frontier.goods[g] -= goods[g];
          s.frontier!.goodsBank[g] += goods[g];
        }
      statsOf(s, me.id).discarded += need;
      delete s.pendingDiscards[me.id];
      log(s, now, `${me.name} discards ${need} cards.`, me.id);
      if (!Object.keys(s.pendingDiscards).length) afterDiscards(s, fctx);
      break;
    }
    case 'moveRaider': {
      requirePhase('moveRaider');
      requireTurn();
      if (!legalRaiderTiles(s).includes(action.tile)) fail('The Raider cannot go there');
      s.raiderTile = action.tile;
      log(s, now, `${me.name} moves the Raider.`, me.id);
      const victims = new Set<string>();
      for (const v of s.board.tiles[action.tile].vertices) {
        const b = s.buildings[v];
        if (b && b.owner !== me.id && handSize(playerById(s, b.owner)!) > 0) victims.add(b.owner);
      }
      s.stealCandidates = [...victims];
      if (victims.size === 0) setPhase(s, s.afterRaider, now);
      else if (victims.size === 1) stealFrom(s, s.stealCandidates[0], rng, now);
      else setPhase(s, 'steal', now);
      break;
    }
    case 'steal': {
      requirePhase('steal');
      requireTurn();
      if (!s.stealCandidates.includes(action.victim)) fail('You cannot steal from that player');
      stealFrom(s, action.victim, rng, now);
      break;
    }

    // ----- building
    case 'buildRoad': {
      if (s.phase === 'roadBuilding') {
        requireTurn();
        if (!legalRoadSpots(s, me.id).includes(action.edge)) fail('You cannot build a road there');
        placeRoad(s, me, action.edge, now);
        s.freeRoads--;
        if (s.freeRoads <= 0 || legalRoadSpots(s, me.id).length === 0) {
          s.freeRoads = 0;
          setPhase(s, 'main', now);
        }
      } else {
        canBuildNow();
        if (!legalRoadSpots(s, me.id).includes(action.edge)) fail('You cannot build a road there');
        pay(s, me, COSTS.road);
        placeRoad(s, me, action.edge, now);
      }
      statsOf(s, me.id).roadsBuilt++;
      log(s, now, `${me.name} builds a Road.`, me.id);
      break;
    }
    case 'buildVillage': {
      canBuildNow();
      if (!legalVillageSpots(s, me.id).includes(action.vertex)) fail('You cannot build a Village there');
      pay(s, me, COSTS.village);
      placeBuilding(s, me, action.vertex, now);
      statsOf(s, me.id).villagesBuilt++;
      log(s, now, `${me.name} builds a Village.`, me.id);
      break;
    }
    case 'buildTown': {
      canBuildNow();
      if (!legalTownSpots(s, me.id).includes(action.vertex)) fail('You can only upgrade your own Village');
      pay(s, me, COSTS.town);
      // Rebuilding a ruined town frees no village piece: there was none on the board.
      if (s.buildings[action.vertex].kind === 'village') me.villagesLeft++;
      s.buildings[action.vertex] = { owner: me.id, kind: 'town' };
      me.townsLeft--;
      statsOf(s, me.id).townsBuilt++;
      log(s, now, `${me.name} upgrades to a Town.`, me.id);
      break;
    }
    case 'buyFortune': {
      canBuildNow();
      if (isFrontier(s)) fail('Frontier games have no Fortune cards');
      if (!s.fortuneDeck.length) fail('The Fortune deck is empty');
      pay(s, me, COSTS.fortune);
      me.newFortunes.push(s.fortuneDeck.pop()!);
      statsOf(s, me.id).fortunesBought++;
      log(s, now, `${me.name} buys a Fortune card.`, me.id);
      break;
    }

    // ----- fortune cards
    case 'playGuard': {
      requirePhase('roll', 'main');
      requireTurn();
      playFortune('guard');
      me.guardsPlayed++;
      log(s, now, `${me.name} plays a Robber card.`, me.id);
      updateStrongestGuard(s, me, now);
      beginRaider(s, s.phase === 'roll' ? 'roll' : 'main', now);
      break;
    }
    case 'playRoadBuilder': {
      requirePhase('main');
      requireTurn();
      playFortune('roadBuilder');
      s.freeRoads = Math.min(2, me.roadsLeft);
      log(s, now, `${me.name} plays Road Builder.`, me.id);
      if (s.freeRoads > 0 && legalRoadSpots(s, me.id).length) setPhase(s, 'roadBuilding', now);
      break;
    }
    case 'playWindfall': {
      requirePhase('main');
      requireTurn();
      const want = emptyCounts();
      for (const r of action.resources) want[r]++;
      for (const r of RESOURCES) if (s.bank[r] < want[r]) fail(`The bank doesn't have enough ${r}`);
      playFortune('windfall');
      for (const r of action.resources) fromBank(s, me, r, 1);
      log(s, now, `${me.name} plays 2 cards of choice.`, me.id);
      break;
    }
    case 'playMonopoly': {
      requirePhase('main');
      requireTurn();
      playFortune('monopoly');
      let taken = 0;
      for (const p of s.players) {
        if (p.id === me.id) continue;
        taken += p.hand[action.resource];
        me.hand[action.resource] += p.hand[action.resource];
        p.hand[action.resource] = 0;
      }
      statsOf(s, me.id).monopolyTaken += taken;
      statsOf(s, me.id).monopolyBest = Math.max(statsOf(s, me.id).monopolyBest ?? 0, taken);
      log(s, now, `${me.name} plays Monopoly on ${action.resource} and takes ${taken}.`, me.id);
      break;
    }

    // ----- trading
    case 'bankTrade': {
      requirePhase('main');
      requireTurn();
      if (action.give === action.get) fail('Pick two different cards');
      tradeWithBank(s, me, { [action.give]: tradeRate(s, me.id, action.give) }, { [action.get]: 1 }, now);
      break;
    }
    case 'bankTradeMany': {
      requirePhase('main');
      requireTurn();
      const terms = tradeTerms(action);
      checkTradeTerms(s, terms);
      tradeWithBank(s, me, { ...terms.give, ...terms.giveGoods }, { ...terms.get, ...terms.getGoods }, now);
      break;
    }
    case 'offerTrade': {
      requirePhase('main');
      requireTurn();
      const terms = tradeTerms(action);
      checkTradeTerms(s, terms);
      if (!canAfford(me, terms.give) || !hasGoods(me, terms.giveGoods)) fail('You do not have those cards');
      const to = action.to?.filter((id) => id !== me.id && playerById(s, id)) ?? null;
      if (to && !to.length) fail('Pick at least one player to trade with');
      if (s.trades.filter((t) => t.from === me.id).length >= MAX_OPEN_TRADES) fail(`You can have ${MAX_OPEN_TRADES} offers open at once`);
      s.trades.push({
        id: s.nextTradeId++,
        from: me.id,
        ...terms,
        to,
        responses: {},
        expiresAt: now + TRADE_ANSWER_MS,
      });
      log(s, now, `${me.name} offers a trade.`, me.id);
      break;
    }
    case 'respondTrade': {
      requirePhase('main');
      const t = openTrade(s, action.trade, me.id);
      // Answers can be changed (accept after declining, or the other way) until the offerer confirms.
      if (action.response === 'accept' && (!canAfford(me, t.get) || !hasGoods(me, t.getGoods))) fail('You do not have the cards they want');
      t.responses[me.id] = action.response;
      if (t.counters) delete t.counters[me.id];
      closeDeclinedTrades(s, now);
      break;
    }
    case 'counterTrade': {
      requirePhase('main');
      const t = openTrade(s, action.trade, me.id);
      const mine = tradeTerms(action);
      checkTradeTerms(s, mine);
      if (!canAfford(me, mine.give) || !hasGoods(me, mine.giveGoods)) fail('You do not have those cards');
      t.responses[me.id] = 'counter';
      // Stored in the offerer's terms: what the offerer would give and get.
      t.counters = { ...(t.counters ?? {}), [me.id]: tradeTerms({ give: mine.get, get: mine.give, giveGoods: mine.getGoods, getGoods: mine.giveGoods }) };
      log(s, now, `${me.name} makes a counter-offer.`, me.id);
      break;
    }
    case 'confirmTrade': {
      requirePhase('main');
      requireTurn();
      const t = s.trades.find((x) => x.id === action.trade && x.from === me.id) ?? fail('That offer is closed');
      const terms =
        (t.responses[action.with] === 'counter' ? t.counters?.[action.with] : t.responses[action.with] === 'accept' ? t : null) ??
        fail('That player has not accepted');
      const other = playerById(s, action.with)!;
      if (!canAfford(me, terms.give) || !canAfford(other, terms.get) || !hasGoods(me, terms.giveGoods) || !hasGoods(other, terms.getGoods))
        fail('Someone no longer has the cards');
      for (const r of RESOURCES) {
        me.hand[r] += terms.get[r] - terms.give[r];
        other.hand[r] += terms.give[r] - terms.get[r];
      }
      if (me.frontier && other.frontier) {
        const give = goodsOf(terms.giveGoods);
        const get = goodsOf(terms.getGoods);
        for (const g of GOODS) {
          me.frontier.goods[g] += get[g] - give[g];
          other.frontier.goods[g] += give[g] - get[g];
        }
      }
      s.trades = s.trades.filter((x) => x !== t);
      for (const [who, away, got] of [
        [me.id, countTotal(terms.give) + countGoods(goodsOf(terms.giveGoods)), countTotal(terms.get) + countGoods(goodsOf(terms.getGoods))],
        [other.id, countTotal(terms.get) + countGoods(goodsOf(terms.getGoods)), countTotal(terms.give) + countGoods(goodsOf(terms.giveGoods))],
      ] as const) {
        const st = statsOf(s, who);
        st.playerTrades++;
        st.cardsTradedAway += away;
        st.cardsTradedFor += got;
      }
      log(s, now, `${me.name} trades with ${other.name}.`, me.id);
      break;
    }
    case 'cancelTrade': {
      requireTurn();
      if (action.trade !== undefined && !s.trades.some((t) => t.id === action.trade && t.from === me.id)) fail('That offer is already closed');
      s.trades = s.trades.filter((t) => t.from !== me.id || (action.trade !== undefined && t.id !== action.trade));
      break;
    }

    // ----- ending turns
    case 'takeGold': {
      // Like Wellspring, Gold never holds up the turn: pick any time before the next roll.
      if (s.phase === 'ended' || !s.pendingGold?.[me.id]) fail('Gold has nothing for you right now');
      takeGold(s, me, action.resource, now);
      break;
    }
    case 'endTurn': {
      requirePhase('main');
      requireTurn();
      if (isFrontier(s) && cardsOf(me).length > GUILD_HAND_LIMIT) fail(`Discard down to ${GUILD_HAND_LIMIT} Guild cards first`);
      s.trades = [];
      const n = s.players.length;
      const first = nextRequester(s, s.current);
      if (first !== null) {
        s.extraBuilder = first;
        setPhase(s, 'extraBuild', now);
        const names = s.players.filter((p) => (s.buildRequests ?? []).includes(p.id)).map((p) => p.name);
        log(s, now, `Special build phase: ${names.join(', ')}.`);
      } else {
        startTurn(s, (s.current + 1) % n, now);
      }
      break;
    }
    case 'passExtraBuild': {
      requirePhase('extraBuild');
      if (s.extraBuilder === null || s.players[s.extraBuilder].id !== me.id) fail('It is not your build window');
      const next = nextRequester(s, s.extraBuilder!);
      if (next === null) startTurn(s, (s.current + 1) % s.players.length, now);
      else {
        s.extraBuilder = next;
        s.phaseStartedAt = now;
      }
      break;
    }
    case 'requestExtraBuild': {
      if (!specialBuildOn(s)) fail('This game has no special build phase');
      if (isCurrent) fail('Raise the flag during another player\'s turn');
      requirePhase(...FLAG_PHASES);
      s.buildRequests ??= [];
      const had = s.buildRequests.includes(me.id);
      if (action.on && !had) s.buildRequests.push(me.id);
      if (!action.on && had) s.buildRequests = s.buildRequests.filter((id) => id !== me.id);
      break;
    }
    // ----- Frontier Guild cards
    case 'playGuildCard':
      if (!isFrontier(s)) fail('Guild cards are a Frontier rule');
      playGuildCard(s, action, cardCtx());
      break;
    case 'discardGuildCard': {
      if (!isFrontier(s)) fail('Guild cards are a Frontier rule');
      const pending = s.frontier!.pendingCardDiscard?.includes(me.id);
      if (!pending && !(isCurrent && cardsOf(me).length > GUILD_HAND_LIMIT)) fail('You may keep your cards');
      discardCard(s, me, action.card, fctx);
      break;
    }
    case 'pickCards':
      requirePhase('cardPick');
      pickCards(s, action.take, cardCtx());
      break;
    case 'answerCard':
      requirePhase('cardChoice');
      answerCard(s, action, { ...cardCtx(), continueRoll: (total) => continueRoll(s, total, fctx) });
      break;
    default:
      if (!isFrontierAction(action)) fail('Unknown action');
      applyFrontierAction(s, action, {
        ...fctx,
        me,
        isCurrent,
        requireTurn,
        requirePhase,
        canBuildNow,
        pay: (cost) => pay(s, me, cost),
        setPhase: (phase) => setPhase(s, phase, now),
        beginRaider: () => beginRaider(s, 'main', now),
        continueRoll: (total) => continueRoll(s, total, fctx),
        updateGrandRoute: () => updateGrandRoute(s, now),
      });
  }

  if (isCurrent) checkWin(s, now);
  s.rng = rng.state;
  return s;
}

// ---------------------------------------------------------------------------
// Turn timer: what to do when the acting player runs out of time.

function weightedIndex(weights: number[], rng: Rng): number {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return rng.int(weights.length);
  let x = rng.next() * total;
  for (let i = 0; i < weights.length; i++) if ((x -= weights[i]) < 0) return i;
  return weights.length - 1;
}

const PIPS: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

/**
 * Where the Raider goes when the player runs out of time: a tile that blocks other players' production,
 * picked at random but weighted towards the leaders (more points, more likely) and busy numbers.
 * Never a tile with the mover's own buildings if there is any other choice.
 */
function autoRaiderTile(s: GameState, mover: string, rng: Rng): number {
  const tiles = legalRaiderTiles(s);
  const score = (t: number) => {
    const tile = s.board.tiles[t];
    let v = 0;
    for (const vx of tile.vertices) {
      const b = s.buildings[vx];
      if (!b) continue;
      if (b.owner === mover) return -1;
      v += (publicPoints(s, b.owner) + 1) ** 2 * (b.kind === 'town' ? 2 : 1) * (PIPS[tile.number ?? 0] ?? 0);
    }
    return v;
  };
  const scored = tiles.map((t) => ({ t, v: score(t) }));
  const good = scored.filter((x) => x.v > 0);
  if (good.length) return good[weightedIndex(good.map((x) => x.v), rng)].t;
  const safe = scored.filter((x) => x.v === 0);
  return (safe.length ? safe : scored)[rng.int((safe.length ? safe : scored).length)].t;
}

export function autoAct(state: GameState, now = Date.now()): GameState {
  let s = state;
  const rng = new Rng(s.rng ^ now);
  const pick = <T>(arr: T[]) => arr[rng.int(arr.length)];
  const cur = currentPlayer(s).id;
  // Out of time with a Capital paid for but not placed: it goes on a random Town, and then the turn ends.
  const owed = s.frontier?.pendingCapital;
  if (owed) {
    s = applyAction(s, owed.player, { type: 'placeCapital', vertex: pick(capitalSpots(s, owed.player)) }, now);
    if (s.phase === 'ended') return s;
  }
  switch (s.phase) {
    case 'setup':
      if (s.setupStep!.expect === 'village') s = applyAction(s, cur, { type: 'placeVillage', vertex: pick(legalVillageSpots(s, cur)) }, now);
      s = applyAction(s, cur, { type: 'placeRoad', edge: pick(legalRoadSpots(s, cur)) }, now);
      return s;
    case 'roll':
      return applyAction(s, cur, { type: 'rollDice' }, now);
    case 'discard':
      for (const [id, need] of Object.entries(s.pendingDiscards)) {
        const p = playerById(s, id)!;
        const pool = cardPool(p);
        rng.shuffle(pool);
        const cards = emptyCounts();
        const goods = emptyGoods();
        for (const r of pool.slice(0, need)) {
          if (isGood(r)) goods[r]++;
          else cards[r]++;
        }
        s = applyAction(s, id, p.frontier ? { type: 'discard', cards, goods } : { type: 'discard', cards }, now);
      }
      return s;
    case 'cardPick':
      return applyAction(s, s.frontier!.cardPick!.by, { type: 'pickCards', take: defaultPick(s) }, now);
    case 'cardChoice':
      return applyAction(s, s.frontier!.cardChoice!.queue[0], defaultAnswer(s), now);
    case 'raidLoss':
    case 'pushRelocate':
      for (const id of actingPlayers(s)) {
        const a = defaultFrontierAction(s, id);
        if (a) s = applyAction(s, id, a, now);
      }
      return s;
    case 'moveRaider':
      return applyAction(s, cur, { type: 'moveRaider', tile: autoRaiderTile(s, cur, rng) }, now);
    case 'steal': {
      // Players with more points are more likely to be robbed.
      const weights = s.stealCandidates.map((id) => publicPoints(s, id) + 1);
      return applyAction(s, cur, { type: 'steal', victim: s.stealCandidates[weightedIndex(weights, rng)] }, now);
    }
    case 'roadBuilding':
      s = structuredClone(s);
      s.freeRoads = 0;
      s.phase = 'main';
      return applyAction(s, cur, { type: 'endTurn' }, now);
    case 'main': {
      // Out of time with too many Guild cards: let go of the least useful ones first.
      const cards = playerById(s, cur)!.frontier?.cards ?? [];
      for (let extra = cards.length - GUILD_HAND_LIMIT; extra > 0; extra--)
        s = applyAction(s, cur, { type: 'discardGuildCard', card: cheapestCard(playerById(s, cur)!.frontier!.cards!) }, now);
      return applyAction(s, cur, { type: 'endTurn' }, now);
    }
    case 'extraBuild':
      return applyAction(s, s.players[s.extraBuilder!].id, { type: 'passExtraBuild' }, now);
    default:
      return s;
  }
}

// ---------------------------------------------------------------------------
// What each player is allowed to see.

export interface GameView extends Omit<GameState, 'rng' | 'fortuneDeck' | 'diceDeck' | 'bank'> {
  you: string;
  bank: ResourceCounts | null;
  fortuneDeckCount: number;
  handCounts: Record<string, number>;
  fortuneCounts: Record<string, number>;
  points: Record<string, number>; // public points (your own includes hidden cards)
  /** Frontier: how many Guild cards each player holds (point cards not included). */
  guildCardCounts: Record<string, number>;
  /** Frontier: how many of each player's Guild cards come from each deck (the card backs are public). */
  guildCardDecks: Record<string, Record<Guild, number>>;
  /** Frontier: cards left in each Guild deck. */
  deckCounts: Record<Guild, number> | null;
}

export function viewFor(s: GameState, playerId: string): GameView {
  const handCounts: Record<string, number> = {};
  const fortuneCounts: Record<string, number> = {};
  const points: Record<string, number> = {};
  const guildCardCounts: Record<string, number> = {};
  const guildCardDecks: Record<string, Record<Guild, number>> = {};
  const revealAll = s.phase === 'ended';
  // Broker and Informant let their player look at one opponent's cards while they pick.
  const pick = s.frontier?.cardPick;
  const peek = pick && pick.by === playerId ? pick : null;
  const players = s.players.map((p) => {
    handCounts[p.id] = handSize(p);
    guildCardCounts[p.id] = p.frontier?.cards?.length ?? 0;
    guildCardDecks[p.id] = { learning: 0, commerce: 0, order: 0 };
    for (const c of p.frontier?.cards ?? []) guildCardDecks[p.id][CARD_GUILD[c]]++;
    fortuneCounts[p.id] = p.fortunes.length + p.newFortunes.length;
    points[p.id] = p.id === playerId || revealAll ? totalPoints(s, p.id) : publicPoints(s, p.id);
    if (p.id === playerId || revealAll) return structuredClone(p);
    const hidden = { ...structuredClone(p), fortunes: [], newFortunes: [] };
    const seesHand = peek?.victim === p.id && peek.card === 'broker';
    const seesCards = peek?.victim === p.id && peek.card === 'informant';
    if (!seesHand) hidden.hand = emptyCounts();
    if (hidden.frontier) {
      if (!seesHand) hidden.frontier.goods = emptyGoods();
      if (!seesCards) hidden.frontier.cards = [];
    }
    return hidden;
  });
  const { rng: _r, fortuneDeck, diceDeck: _d, bank, ...rest } = s;
  const view = structuredClone(rest);
  // Tiles in fog stay secret until a road uncovers them (or the game ends).
  if (s.fog && !revealAll) for (const t of s.fog) Object.assign(view.board.tiles[t], { terrain: 'wasteland', number: null });
  const decks = s.frontier?.decks;
  if (view.frontier) delete view.frontier.decks;
  return {
    ...view,
    players,
    you: playerId,
    bank: s.settings.hideBankCards ? null : { ...bank },
    fortuneDeckCount: fortuneDeck.length,
    handCounts,
    fortuneCounts,
    points,
    guildCardCounts,
    guildCardDecks,
    deckCounts: decks ? { learning: decks.learning.length, commerce: decks.commerce.length, order: decks.order.length } : null,
  };
}

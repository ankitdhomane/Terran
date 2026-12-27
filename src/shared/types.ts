// Core data types shared by the engine, the server and the client.

export const RESOURCES = ['timber', 'clay', 'wool', 'grain', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
export type ResourceCounts = Record<Resource, number>;

/** Gold pays one resource of the player's choice per Village (two per Town). */
export type TerrainType = 'forest' | 'hills' | 'pasture' | 'field' | 'mountain' | 'wasteland' | 'gold';

export const TERRAIN_RESOURCE: Record<TerrainType, Resource | null> = {
  forest: 'timber',
  hills: 'clay',
  pasture: 'wool',
  field: 'grain',
  mountain: 'ore',
  wasteland: null,
  gold: null,
};

// ----- Frontier mode (optional expansion): goods, guilds, wardens and raids.

export const GOODS = ['charts', 'cloth', 'coin'] as const;
export type Good = (typeof GOODS)[number];
export type GoodsCounts = Record<Good, number>;

/** Anything that can sit in a hand: a resource or a good. */
export type Card = Resource | Good;

export const GUILDS = ['learning', 'commerce', 'order'] as const;
export type Guild = (typeof GUILDS)[number];
export const GUILD_GOOD: Record<Guild, Good> = { learning: 'charts', commerce: 'cloth', order: 'coin' };
/** Towns on these tiles make one good plus one resource instead of two resources. */
export const TERRAIN_GOOD: Partial<Record<TerrainType, Good>> = { forest: 'charts', pasture: 'cloth', mountain: 'coin' };

export type OmenFace = 'ship' | Guild;
export type GameMode = 'classic' | 'frontier';
export type WardenRank = 1 | 2 | 3;

export interface Warden {
  owner: string;
  rank: WardenRank;
  active: boolean;
  /** Turn number when it was last activated: a warden can act only if it was active before this turn began. */
  activatedTurn: number;
  /** Turn number when it was last promoted: one promotion per warden per turn. */
  promotedTurn: number;
}

export interface PlayerFrontier {
  goods: GoodsCounts;
  guilds: Record<Guild, number>; // 0..5
  shields: number;
  /** Guild cards in hand (hidden from others). Optional so games saved before Guild cards still load. */
  cards?: GuildCardId[];
  /** Point cards (Library, Charter) shown face up: +1 point each. */
  pointCards?: GuildCardId[];
}

/** The 25 Guild cards. Learning, Commerce and Order each have a deck of 18. */
export const GUILD_CARDS = {
  learning: { foresight: 2, scaffolding: 2, mason: 1, surveyor: 2, harvest: 2, remedy: 2, deepShaft: 2, library: 1, pathfinders: 2, forge: 2 },
  commerce: { exchange: 2, broker: 2, caravan: 2, trader: 6, demand: 4, scarcity: 2 },
  order: { magistrate: 2, charter: 1, defector: 2, envoy: 2, scheme: 2, unrest: 2, informant: 3, muster: 2, feast: 2 },
} as const;
export type GuildCardId = { [G in Guild]: keyof (typeof GUILD_CARDS)[G] }[Guild];
export const POINT_CARDS: readonly GuildCardId[] = ['library', 'charter'];
/** Most Guild cards you may keep (point cards don't count). */
export const GUILD_HAND_LIMIT = 4;

/**
 * A choice other players make, one at a time from `queue`:
 * exchange (give a good), feast (give 2 cards), unrest (discard half), defector (give up a warden),
 * defectorPlace (the card's player places the new warden), deck (a tied top defender picks a Guild deck).
 */
export interface CardChoice {
  kind: 'exchange' | 'feast' | 'unrest' | 'defector' | 'defectorPlace' | 'deck';
  by: string;
  queue: string[];
  /** Exchange: the resource the card's player gives back. */
  resource?: Resource | null;
  /** Defector: rank of the warden given up. */
  rank?: WardenRank;
}

/** A card being resolved that needs the player to pick from another player's hidden cards. */
export interface CardPick {
  card: 'broker' | 'informant';
  by: string;
  victim: string;
}

export interface FrontierState {
  omen: OmenFace | null;
  fleet: number; // 0..fleetLength
  /** Spaces the fleet sails before landing, fixed when the game starts. */
  fleetLength: number;
  raids: number; // raids so far; the Robber unlocks after the first
  wardens: Record<number, Warden>; // vertex -> warden
  ramparts: Record<number, string>; // vertex (a town) -> owner
  capitals: Record<Guild, { owner: string; vertex: number } | null>;
  /** A Capital just earned and paid for, waiting for its player to pick the Town. They do nothing else until then. */
  pendingCapital?: { player: string; guild: Guild } | null;
  goodsBank: GoodsCounts;
  /** Players who must pick a town to lose after a failed defence. */
  pendingLoss: string[];
  /** Players who may take a free resource from Wellspring this roll. */
  pendingWellspring: string[];
  /** A warden pushed off its spot, waiting for its owner to move it. */
  displaced: { owner: string; rank: WardenRank; active: boolean; activatedTurn: number } | null;
  /** Dice total to carry on with once a raid is resolved. */
  pendingRoll: number | null;
  /** Guild card decks; the top card is the last one. Hidden from players. */
  decks?: Record<Guild, GuildCardId[]>;
  /** The Trader piece: +1 point to its owner, and 2:1 bank trades for its tile's resource. */
  trader?: { owner: string; tile: number } | null;
  /** Players holding one Guild card too many after drawing on someone else's turn. */
  pendingCardDiscard?: string[];
  /** Effects of cards played this turn. */
  turnEffects?: { scaffolding?: 'ready' | 'used'; caravan?: Card | null };
  /** Broker or Informant waiting for its player to pick. */
  cardPick?: CardPick | null;
  /** Players answering a card (or a tied raid), one at a time. */
  cardChoice?: CardChoice | null;
}

export const emptyGoods = (): GoodsCounts => ({ charts: 0, cloth: 0, coin: 0 });
export const countGoods = (g: GoodsCounts) => GOODS.reduce((s, k) => s + g[k], 0);
export const isGood = (c: string): c is Good => (GOODS as readonly string[]).includes(c);

export const FRONTIER_COSTS = {
  warden: { wool: 1, ore: 1 },
  promote: { wool: 1, ore: 1 },
  activate: { grain: 1 },
  rampart: { clay: 2 },
} satisfies Record<string, Partial<ResourceCounts>>;

export const FRONTIER_LIMITS = { wardensPerRank: 2, ramparts: 3 } as const;

export type FortuneType = 'guard' | 'victoryPoint' | 'roadBuilder' | 'windfall' | 'monopoly';

export type MapId =
  | 'smallIsle'
  | 'crescentBay'
  | 'longReach'
  | 'twinCoast'
  | 'lagoon'
  | 'hourglass'
  | 'greatArchipelago'
  | 'inlandSea'
  | 'serpent'
  | 'mistwood'
  | 'desertCoves'
  | 'goldRush'
  | 'goldBasin';

export interface GameSettings {
  mapId: MapId | 'auto' | 'random' | 'custom'; // auto = suggested from player count, custom = customMap
  /** A map from the map maker, as its share code. Used when mapId is 'custom'. */
  customMap?: string;
  maxPlayers: number; // 2..8
  privateGame: boolean;
  pointsToWin: number; // POINTS_RANGE: 10..20
  discardLimit: number; // 5..20
  turnTimerSeconds: number; // 0 = off
  extraBuildPhase: boolean; // only used with 5+ players
  hideBankCards: boolean;
  friendlyRaider: boolean;
  balancedDice: boolean;
  /** 5+ players: whoever places their first Village last gets 1 card of their choice after the opening. */
  catchUpCard: boolean;
  /** Classic rules, or the Frontier expansion. */
  mode: GameMode;
}

export const DEFAULT_SETTINGS: GameSettings = {
  mapId: 'auto',
  maxPlayers: 4,
  privateGame: true,
  pointsToWin: 10,
  discardLimit: 7,
  turnTimerSeconds: 60,
  extraBuildPhase: true,
  hideBankCards: false,
  friendlyRaider: false,
  balancedDice: false,
  catchUpCard: true,
  mode: 'classic',
};

/** Default points to win for each mode. */
/** Points to win a host can pick (Ankit: never less than 10). */
export const POINTS_RANGE = { min: 10, max: 20 } as const;
export const MODE_POINTS: Record<GameMode, number> = { classic: 10, frontier: 13 };
/** Frontier is for up to 6 players; Classic goes to 8. */
export const MODE_MAX_PLAYERS: Record<GameMode, number> = { classic: 8, frontier: 6 };

export interface Tile {
  id: number;
  x: number; // centre, in hex-size units
  y: number;
  terrain: TerrainType;
  number: number | null;
  vertices: number[]; // 6 vertex ids, clockwise from top
  edges: number[]; // 6 edge ids
}

export interface Vertex {
  id: number;
  x: number;
  y: number;
  tiles: number[];
  edges: number[];
  neighbors: number[];
  harbor: number | null; // harbor id
}

export interface Edge {
  id: number;
  a: number; // vertex id
  b: number;
  tiles: number[];
}

export interface Harbor {
  id: number;
  resource: Resource | null; // null = 3:1 any
  edge: number;
}

/** A built-in map, or one made in the map maker. */
export type BoardMapId = MapId | 'custom';

export interface Board {
  mapId: BoardMapId;
  /** Map maker maps: the map's name. */
  mapName?: string;
  tiles: Tile[];
  vertices: Vertex[];
  edges: Edge[];
  harbors: Harbor[];
}

export interface Player {
  id: string;
  name: string;
  color: string;
  hand: ResourceCounts;
  fortunes: FortuneType[]; // in hand, playable
  newFortunes: FortuneType[]; // bought this turn, not yet playable
  guardsPlayed: number;
  villagesLeft: number;
  townsLeft: number;
  roadsLeft: number;
  longestRoad: number;
  /** Frontier mode only. */
  frontier?: PlayerFrontier;
}

/** One side's view of a deal: what they give and get, resources and (Frontier) goods. */
export interface TradeTerms {
  give: ResourceCounts;
  get: ResourceCounts;
  giveGoods?: GoodsCounts;
  getGoods?: GoodsCounts;
}

export interface TradeOffer {
  id: number;
  from: string;
  give: ResourceCounts; // what the offerer gives
  get: ResourceCounts; // what the offerer wants
  /** Frontier: goods in the deal, on the same sides as give/get. */
  giveGoods?: GoodsCounts;
  getGoods?: GoodsCounts;
  to: string[] | null; // null = everyone
  responses: Record<string, 'accept' | 'reject' | 'counter'>;
  /** When players who haven't answered are counted as declining (ms timestamp). */
  expiresAt: number;
  /** Counter-offers, by player, in the offerer's terms: what the offerer would give and get. */
  counters?: Record<string, TradeTerms>;
}

export type Phase =
  | 'setup'
  | 'roll'
  | 'discard'
  | 'moveRaider'
  | 'steal'
  | 'main'
  | 'roadBuilding'
  | 'extraBuild'
  | 'raidLoss' // Frontier: players pick which town the raiders take
  | 'pushRelocate' // Frontier: a pushed warden's owner moves it
  | 'cardPick' // Frontier: Broker or Informant, picking from another player's cards
  | 'cardChoice' // Frontier: other players answer a card, or tied defenders pick a deck
  | 'ended';

export interface LogEntry {
  t: number;
  player?: string;
  text: string;
}

/** Running totals for the end-of-game screen. Everything here is public information. */
export interface PlayerStats {
  produced: ResourceCounts; // cards gained from dice rolls
  starting: number; // cards from the second opening village
  blocked: number; // cards the Raider stopped this player from collecting
  rolls: number;
  stole: number;
  robbedOf: number;
  discarded: number;
  playerTrades: number;
  cardsTradedAway: number;
  cardsTradedFor: number;
  bankTrades: number;
  cardsToBank: number;
  fortunesBought: number;
  fortunesPlayed: Record<FortuneType, number>;
  monopolyTaken: number;
  roadsBuilt: number;
  villagesBuilt: number;
  townsBuilt: number;
  /** Most cards (goods and Gold picks included) from a single roll. */
  bestRoll: number;
  /** Rolls in a row, by anyone, that gave this player nothing: now, and the longest run. */
  drought: number;
  longestDrought: number;
  /** Fogged tiles this player's roads uncovered. */
  uncovered: number;
  /** Most cards taken by one Monopoly. */
  monopolyBest: number;
  /** Frontier: goods collected from dice rolls. Optional so older saved games still load. */
  goodsProduced?: GoodsCounts;
  /** Frontier: Guild cards drawn, by deck (point cards included). */
  guildDrawn?: Record<Guild, number>;
  /** Frontier: Guild cards played, by card. */
  guildPlayed?: Partial<Record<GuildCardId, number>>;
  /** Frontier: towns lost to the raiders. */
  townsLost?: number;
}

export interface GameStats {
  dice: number[]; // index = dice total (2..12)
  players: Record<string, PlayerStats>;
  startedAt: number;
  endedAt: number | null;
  /** Frontier: how raids ended once the fleet landed. A landing with no towns on the island counts in neither. */
  raids?: { held: number; fell: number };
}

export const emptyPlayerStats = (): PlayerStats => ({
  produced: emptyCounts(),
  starting: 0,
  blocked: 0,
  rolls: 0,
  stole: 0,
  robbedOf: 0,
  discarded: 0,
  playerTrades: 0,
  cardsTradedAway: 0,
  cardsTradedFor: 0,
  bankTrades: 0,
  cardsToBank: 0,
  fortunesBought: 0,
  fortunesPlayed: { guard: 0, victoryPoint: 0, roadBuilder: 0, windfall: 0, monopoly: 0 },
  monopolyTaken: 0,
  roadsBuilt: 0,
  villagesBuilt: 0,
  townsBuilt: 0,
  bestRoll: 0,
  drought: 0,
  longestDrought: 0,
  uncovered: 0,
  monopolyBest: 0,
});

/** The running stats for a player (games created before stats existed get a fresh record). */
export function statsOf(s: GameState, id: string): PlayerStats {
  s.stats ??= { dice: Array(13).fill(0), players: {}, startedAt: s.phaseStartedAt, endedAt: null };
  return (s.stats.players[id] ??= emptyPlayerStats());
}

export interface GameState {
  settings: GameSettings;
  board: Board;
  players: Player[];
  current: number; // index into players
  phase: Phase;
  setupStep: { round: 0 | 1; expect: 'village' | 'road'; lastVillage: number | null } | null;
  turnNumber: number;
  dice: [number, number] | null;
  hasRolled: boolean;
  fortunePlayedThisTurn: boolean;
  pendingDiscards: Record<string, number>; // playerId -> cards still to discard
  raiderTile: number;
  afterRaider: 'roll' | 'main'; // where to go once the raider is resolved
  stealCandidates: string[];
  freeRoads: number;
  extraBuilder: number | null; // index of player currently in the special build phase
  /** Players who raised their flag during this turn to build when it ends (5+ players, setting on). */
  buildRequests: string[];
  roads: Record<number, string>; // edge -> player
  /** 'ruined' (Frontier only) is a town the raiders took when no village piece was left: it counts as a village. */
  buildings: Record<number, { owner: string; kind: 'village' | 'town' | 'ruined' }>; // vertex -> building
  bank: ResourceCounts;
  fortuneDeck: FortuneType[];
  diceDeck: number[]; // balanced-dice pairs still to deal from the current shoe (several sets, cut short), encoded as d1*10+d2
  grandRoute: string | null;
  strongestGuard: string | null;
  /** Open player-to-player offers, oldest first. Several can be open at once. */
  trades: TradeOffer[];
  nextTradeId: number;
  winner: string | null;
  log: LogEntry[];
  rng: number; // seeded RNG state
  phaseStartedAt: number; // ms timestamp, for the turn timer
  stats: GameStats;
  /** Frontier mode only. */
  frontier?: FrontierState;
  /** Fog maps only: tiles still hidden in fog. A road touching a tile's edge or corner uncovers it. */
  fog?: number[];
  /** Fog maps only: the tiles that were in fog when the game started. */
  startFog?: number[];
  /** The player owed the catch-up card (5+ players, placed last), until they pick it. */
  catchUp?: string | null;
  /** Gold: cards of their choice each player may still take, by player. */
  pendingGold?: Record<string, number>;
}

export type Action =
  | { type: 'placeVillage'; vertex: number }
  | { type: 'placeRoad'; edge: number }
  | { type: 'rollDice' }
  | { type: 'discard'; cards: ResourceCounts; goods?: GoodsCounts }
  | { type: 'moveRaider'; tile: number }
  | { type: 'steal'; victim: string }
  | { type: 'buildRoad'; edge: number }
  | { type: 'buildVillage'; vertex: number }
  | { type: 'buildTown'; vertex: number }
  | { type: 'buyFortune' }
  | { type: 'playGuard' }
  | { type: 'playRoadBuilder' }
  | { type: 'playWindfall'; resources: [Resource, Resource] }
  | { type: 'playMonopoly'; resource: Resource }
  | { type: 'bankTrade'; give: Card; get: Card } // one lot at your rate, for 1 card
  | { type: 'bankTradeMany'; give: ResourceCounts; get: ResourceCounts; giveGoods?: GoodsCounts; getGoods?: GoodsCounts } // several lots at once
  | { type: 'offerTrade'; give: ResourceCounts; get: ResourceCounts; giveGoods?: GoodsCounts; getGoods?: GoodsCounts; to: string[] | null }
  | { type: 'respondTrade'; trade: number; response: 'accept' | 'reject' }
  | { type: 'counterTrade'; trade: number; give: ResourceCounts; get: ResourceCounts; giveGoods?: GoodsCounts; getGoods?: GoodsCounts } // give/get from the countering player's side
  | { type: 'confirmTrade'; trade: number; with: string }
  | { type: 'cancelTrade'; trade?: number } // no trade id: withdraw all your offers
  | { type: 'endTurn' }
  | { type: 'passExtraBuild' }
  | { type: 'requestExtraBuild'; on: boolean }
  // Frontier
  | { type: 'buildWarden'; vertex: number }
  | { type: 'activateWarden'; vertex: number }
  | { type: 'promoteWarden'; vertex: number }
  | { type: 'moveWarden'; from: number; to: number }
  | { type: 'pushWarden'; from: number; target: number }
  | { type: 'chaseRobber'; vertex: number }
  | { type: 'relocateWarden'; vertex: number | null }
  | { type: 'buildRampart'; vertex: number }
  | { type: 'buyGuildLevel'; guild: Guild }
  | { type: 'placeCapital'; vertex: number } // the Town that becomes the Capital you just earned
  | { type: 'loseTown'; vertex: number }
  | { type: 'takeWellspring'; resource: Resource }
  | { type: 'takeGold'; resource: Resource }
  | ({ type: 'playGuildCard'; card: GuildCardId } & CardParams)
  | { type: 'discardGuildCard'; card: GuildCardId }
  | { type: 'pickCards'; take: string[] }
  | { type: 'answerCard'; cards?: Card[]; vertex?: number | null; guild?: Guild };

/** Choices a Guild card can need. Each card reads only the ones it uses. */
export interface CardParams {
  dice?: [number, number]; // Foresight: white and red
  vertex?: number | null; // Mason, Remedy, Defector (where to put your warden, or none), Scheme (the rival warden)
  vertices?: number[]; // Forge: up to 2 wardens
  tiles?: [number, number]; // Surveyor
  tile?: number; // Trader, Magistrate
  resource?: Resource; // Demand, Exchange (what you give)
  good?: Good; // Scarcity
  pick?: Card; // Caravan
  victim?: string; // Broker, Informant, Defector
  edge?: number; // Envoy: the road to remove
  rebuild?: number | null; // Envoy: where to put your own road back
}

export const emptyCounts = (): ResourceCounts => ({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 0 });

export const countTotal = (c: ResourceCounts) => RESOURCES.reduce((s, r) => s + c[r], 0);

export const PLAYER_COLORS = [
  '#e74c3c', // red
  '#3498db', // blue
  '#f1c40f', // yellow
  '#ecf0f1', // white
  '#e67e22', // orange
  '#2ecc71', // green
  '#9b59b6', // purple
  '#8b5a2b', // brown
];

export const COSTS: Record<'road' | 'village' | 'town' | 'fortune', Partial<ResourceCounts>> = {
  road: { timber: 1, clay: 1 },
  village: { timber: 1, clay: 1, wool: 1, grain: 1 },
  town: { grain: 2, ore: 3 },
  fortune: { wool: 1, grain: 1, ore: 1 },
};

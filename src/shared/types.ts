// Core data types shared by the engine, the server and the client.

export const RESOURCES = ['timber', 'clay', 'wool', 'grain', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
export type ResourceCounts = Record<Resource, number>;

export type TerrainType = 'forest' | 'hills' | 'pasture' | 'field' | 'mountain' | 'wasteland';

export const TERRAIN_RESOURCE: Record<TerrainType, Resource | null> = {
  forest: 'timber',
  hills: 'clay',
  pasture: 'wool',
  field: 'grain',
  mountain: 'ore',
  wasteland: null,
};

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
  | 'serpent';

export interface GameSettings {
  mapId: MapId | 'auto' | 'random'; // auto = suggested from player count
  maxPlayers: number; // 2..8
  privateGame: boolean;
  pointsToWin: number; // 3..20
  discardLimit: number; // 5..20
  turnTimerSeconds: number; // 0 = off
  extraBuildPhase: boolean; // only used with 5+ players
  hideBankCards: boolean;
  friendlyRaider: boolean;
  balancedDice: boolean;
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
};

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

export interface Board {
  mapId: MapId;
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
}

export interface TradeOffer {
  id: number;
  from: string;
  give: ResourceCounts; // what the offerer gives
  get: ResourceCounts; // what the offerer wants
  to: string[] | null; // null = everyone
  responses: Record<string, 'accept' | 'reject' | 'counter'>;
  /** When players who haven't answered are counted as declining (ms timestamp). */
  expiresAt: number;
  /** Counter-offers, by player, in the offerer's terms: what the offerer would give and get. */
  counters?: Record<string, { give: ResourceCounts; get: ResourceCounts }>;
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
}

export interface GameStats {
  dice: number[]; // index = dice total (2..12)
  players: Record<string, PlayerStats>;
  startedAt: number;
  endedAt: number | null;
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
});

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
  buildings: Record<number, { owner: string; kind: 'village' | 'town' }>; // vertex -> building
  bank: ResourceCounts;
  fortuneDeck: FortuneType[];
  diceDeck: number[]; // remaining balanced-dice outcomes, encoded as d1*10+d2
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
}

export type Action =
  | { type: 'placeVillage'; vertex: number }
  | { type: 'placeRoad'; edge: number }
  | { type: 'rollDice' }
  | { type: 'discard'; cards: ResourceCounts }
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
  | { type: 'bankTrade'; give: Resource; get: Resource }
  | { type: 'offerTrade'; give: ResourceCounts; get: ResourceCounts; to: string[] | null }
  | { type: 'respondTrade'; trade: number; response: 'accept' | 'reject' }
  | { type: 'counterTrade'; trade: number; give: ResourceCounts; get: ResourceCounts } // give/get from the countering player's side
  | { type: 'confirmTrade'; trade: number; with: string }
  | { type: 'cancelTrade'; trade?: number } // no trade id: withdraw all your offers
  | { type: 'endTurn' }
  | { type: 'passExtraBuild' }
  | { type: 'requestExtraBuild'; on: boolean };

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

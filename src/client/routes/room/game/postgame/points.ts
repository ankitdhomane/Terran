import type { GameView } from '@shared/engine';
import { GUILDS } from '@shared/types';

export type PointSource = 'villages' | 'towns' | 'capitals' | 'route' | 'robbers' | 'vpCards' | 'shields' | 'pointCards' | 'trader';

export interface SourceInfo {
  key: PointSource;
  label: string;
  /** What one of them is worth, for the column header. */
  each: string;
  color: string;
}

const ALL: Record<PointSource, SourceInfo> = {
  villages: { key: 'villages', label: 'Villages', each: '1 point each', color: '#94a3b8' },
  towns: { key: 'towns', label: 'Towns', each: '2 points each', color: '#0e7fa6' },
  capitals: { key: 'capitals', label: 'Capitals', each: '2 points each, on top of the town', color: '#eab308' },
  route: { key: 'route', label: 'Grand Route', each: '2 points for the longest road', color: '#f97316' },
  robbers: { key: 'robbers', label: 'Most Robbers', each: '2 points for the most Robber cards played', color: '#7c3aed' },
  vpCards: { key: 'vpCards', label: 'VP cards', each: '1 point each', color: '#6366f1' },
  shields: { key: 'shields', label: 'Shields', each: '1 point each, for top defence in a raid', color: '#dc2626' },
  pointCards: { key: 'pointCards', label: 'Point cards', each: 'Library and Charter, 1 point each', color: '#0f9b8e' },
  trader: { key: 'trader', label: 'Trader', each: '1 point for holding the Trader', color: '#c98a14' },
};

/** The ways to score in this game's mode, in the order the table shows them. */
export function pointSources(v: GameView): SourceInfo[] {
  const keys: PointSource[] = v.frontier
    ? ['villages', 'towns', 'capitals', 'route', 'shields', 'pointCards', 'trader']
    : ['villages', 'towns', 'route', 'robbers', 'vpCards'];
  return keys.map((k) => ALL[k]);
}

export interface PointPart {
  points: number;
  /** A short note under the number, such as "3 towns" or "road of 7". */
  detail: string;
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Where each of a player's points came from. The parts add up to the player's score (checked in a test). */
export function pointsBreakdown(v: GameView, id: string): Record<PointSource, PointPart> {
  const p = v.players.find((x) => x.id === id)!;
  const owned = Object.values(v.buildings).filter((b) => b.owner === id);
  const villages = owned.filter((b) => b.kind === 'village').length;
  // A Frontier town the raiders ruined with no village piece left still scores 1, like a village.
  const ruined = owned.filter((b) => b.kind === 'ruined').length;
  const towns = owned.filter((b) => b.kind === 'town').length;
  const f = v.frontier;
  const capitals = f ? GUILDS.filter((g) => f.capitals[g]?.owner === id).length : 0;
  const vp = [...p.fortunes, ...p.newFortunes].filter((c) => c === 'victoryPoint').length;
  const shields = p.frontier?.shields ?? 0;
  const pointCards = p.frontier?.pointCards?.length ?? 0;
  const trader = f?.trader?.owner === id;
  return {
    villages: { points: villages + ruined, detail: plural(villages, 'village') + (ruined ? `, ${ruined} ruined` : '') },
    towns: { points: towns * 2, detail: plural(towns, 'town') },
    capitals: { points: capitals * 2, detail: plural(capitals, 'capital') },
    route: { points: v.grandRoute === id ? 2 : 0, detail: `road of ${p.longestRoad}` },
    robbers: { points: v.strongestGuard === id ? 2 : 0, detail: `${p.guardsPlayed} played` },
    vpCards: { points: vp, detail: plural(vp, 'card') },
    shields: { points: shields, detail: plural(shields, 'shield') },
    pointCards: { points: pointCards, detail: plural(pointCards, 'card') },
    trader: { points: trader ? 1 : 0, detail: trader ? 'holder' : '' },
  };
}

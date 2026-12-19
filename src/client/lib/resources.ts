import type { Card, FortuneType, Guild, Resource } from '@shared/types';

export const RES_ICON: Record<Resource, string> = { timber: '🪵', clay: '🧱', wool: '🐑', grain: '🌾', ore: '🪨' };
export const RES_NAME: Record<Card, string> = { timber: 'Timber', clay: 'Clay', wool: 'Wool', grain: 'Grain', ore: 'Ore', charts: 'Charts', cloth: 'Cloth', coin: 'Coin' };
export const RES_COLOR: Record<Card, string> = {
  timber: '#24955a',
  clay: '#dd6a3d',
  wool: '#86c95a',
  grain: '#efba3a',
  ore: '#8994a6',
  charts: '#0f9b8e',
  cloth: '#c98a14',
  coin: '#3b6fd8',
};

/** Frontier guild colours match their goods. */
export const GUILD_COLOR: Record<Guild, string> = { learning: '#0f9b8e', commerce: '#c98a14', order: '#3b6fd8' };

export const FORTUNE_INFO: Record<FortuneType, { name: string; icon: string; text: string }> = {
  guard: { name: 'Robber', icon: '🛡️', text: 'Move the Raider and steal a card' },
  victoryPoint: { name: 'Victory Point', icon: '⭐', text: 'Worth 1 hidden point' },
  roadBuilder: { name: 'Road Builder', icon: '🛤️', text: 'Build 2 free Roads' },
  windfall: { name: '2 cards of choice', icon: '🎁', text: 'Take any 2 resources from the bank' },
  monopoly: { name: 'Monopoly', icon: '💰', text: 'Take all of one resource from everyone' },
};

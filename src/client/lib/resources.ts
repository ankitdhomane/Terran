import type { FortuneType, Resource } from '@shared/types';

export const RES_ICON: Record<Resource, string> = { timber: '🪵', clay: '🧱', wool: '🐑', grain: '🌾', ore: '🪨' };
export const RES_NAME: Record<Resource, string> = { timber: 'Timber', clay: 'Clay', wool: 'Wool', grain: 'Grain', ore: 'Ore' };
export const RES_COLOR: Record<Resource, string> = { timber: '#2f8a43', clay: '#cf6a3c', wool: '#8fcf5c', grain: '#e9bd3f', ore: '#8b95a3' };

export const FORTUNE_INFO: Record<FortuneType, { name: string; icon: string; text: string }> = {
  guard: { name: 'Guard', icon: '🛡️', text: 'Move the Raider and steal a card' },
  victoryPoint: { name: 'Victory Point', icon: '⭐', text: 'Worth 1 hidden point' },
  roadBuilder: { name: 'Road Builder', icon: '🛤️', text: 'Build 2 free Roads' },
  windfall: { name: 'Windfall', icon: '🎁', text: 'Take any 2 resources from the bank' },
  monopoly: { name: 'Monopoly', icon: '💰', text: 'Take all of one resource from everyone' },
};

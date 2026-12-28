import { RESOURCES, type Resource, type ResourceCounts } from '@shared/types';
import { RES_NAME } from '@client/lib/resources';

/** The cost as single cards in resource order, each marked with whether you already hold it. */
export function costCards(hand: ResourceCounts, cost: Partial<ResourceCounts>): { r: Resource; have: boolean }[] {
  return RESOURCES.flatMap((r) => Array.from({ length: cost[r] ?? 0 }, (_, i) => ({ r, have: i < hand[r] })));
}

/** "1 Wool, 2 Ore": what a cost comes to, or what you still need for it when `hand` is given. */
export function costText(cost: Partial<ResourceCounts>, hand?: ResourceCounts): string {
  return RESOURCES.map((r) => ({ r, n: Math.max(0, (cost[r] ?? 0) - (hand?.[r] ?? 0)) }))
    .filter(({ n }) => n > 0)
    .map(({ r, n }) => `${n} ${RES_NAME[r]}`)
    .join(', ');
}

/** The line under the cards: what is missing, or else why you can't build right now. */
export function buildStatus(p: {
  hand: ResourceCounts;
  cost: Partial<ResourceCounts>;
  /** Pieces (or cards) left to build. */
  left: number;
  hasSpot: boolean;
  canBuildNow: boolean;
  setup: boolean;
}): string {
  if (p.setup) return 'Free during opening placement';
  if (p.left <= 0) return 'None left';
  const missing = costText(p.cost, p.hand);
  if (missing) return `You need ${missing}`;
  if (!p.canBuildNow) return 'You have the cards. Wait for your turn to build';
  if (!p.hasSpot) return 'You have the cards, but no free spot';
  return 'You have the cards';
}

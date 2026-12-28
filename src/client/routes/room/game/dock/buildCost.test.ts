import { describe, expect, it } from 'vitest';
import { COSTS, type ResourceCounts } from '@shared/types';
import { buildStatus, costCards, costText } from './buildCost';

const hand = (h: Partial<ResourceCounts> = {}): ResourceCounts => ({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 0, ...h });
const ready = { left: 3, hasSpot: true, canBuildNow: true, setup: false };

describe('build cost card', () => {
  it('marks only the cards you hold', () => {
    expect(costCards(hand({ grain: 5, ore: 1 }), COSTS.town).map((c) => c.have)).toEqual([true, true, true, false, false]);
  });
  it('names the full cost', () => {
    expect(costText(COSTS.town)).toBe('2 Grain, 3 Ore');
  });
  it('says what is missing', () => {
    expect(buildStatus({ ...ready, hand: hand({ timber: 1, clay: 1, grain: 1 }), cost: COSTS.village })).toBe('You need 1 Wool');
  });
  it('gives the reason when you hold the cards but cannot build', () => {
    const road = { ...ready, hand: hand({ timber: 1, clay: 1 }), cost: COSTS.road };
    expect(buildStatus(road)).toBe('You have the cards');
    expect(buildStatus({ ...road, hasSpot: false })).toContain('no free spot');
    expect(buildStatus({ ...road, hasSpot: false, canBuildNow: false })).toContain('Wait for your turn');
    expect(buildStatus({ ...road, left: 0 })).toBe('None left');
    expect(buildStatus({ ...road, setup: true })).toContain('Free');
  });
});

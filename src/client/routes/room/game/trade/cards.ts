import { GOODS, RESOURCES, emptyCounts, emptyGoods, isGood, type Card, type GoodsCounts, type Player, type ResourceCounts } from '@shared/types';

/** Counts of every card a trade can hold: resources and, in Frontier, goods. */
export type CardCounts = Record<Card, number>;

/** The cards a trade can use in this game. */
export const tradeCards = (frontier: boolean): Card[] => (frontier ? [...RESOURCES, ...GOODS] : [...RESOURCES]);

export const noCards = (): CardCounts => ({ ...emptyCounts(), ...emptyGoods() });

/** Resources and goods side by side, as one set of counts. */
export const joinCards = (res: ResourceCounts, goods?: GoodsCounts): CardCounts => ({ ...res, ...(goods ?? emptyGoods()) });

/** Back to the two halves an action carries; goods only when there are some. */
export function splitCards(c: CardCounts): { res: ResourceCounts; goods?: GoodsCounts } {
  const res = emptyCounts();
  for (const r of RESOURCES) res[r] = c[r];
  const goods = emptyGoods();
  for (const g of GOODS) goods[g] = c[g] ?? 0;
  return GOODS.some((g) => goods[g]) ? { res, goods } : { res };
}

/** How many of a card a player holds. */
export const heldOf = (p: Player, c: Card) => (isGood(c) ? (p.frontier?.goods[c] ?? 0) : p.hand[c]);

import { describe, expect, it } from 'vitest';
import { DICE_SETS, freshDiceShoe } from './engine';
import { Rng } from './rng';

describe('balanced dice shoe', () => {
  it('holds several sets of pairs, with a random cut left undealt', () => {
    const lengths = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const shoe = freshDiceShoe(new Rng(seed));
      expect(shoe.length).toBeGreaterThanOrEqual(DICE_SETS * 36 - 36);
      expect(shoe.length).toBeLessThanOrEqual(DICE_SETS * 36 - 18);
      // No pair ever shows up more often than the number of sets.
      const counts = new Map<number, number>();
      for (const c of shoe) counts.set(c, (counts.get(c) ?? 0) + 1);
      for (const n of counts.values()) expect(n).toBeLessThanOrEqual(DICE_SETS);
      lengths.add(shoe.length);
    }
    expect(lengths.size).toBeGreaterThan(5);
  });

  it('is still far steadier than plain dice over a game, but not an exact spread', () => {
    const ROLLS = 70;
    const spread = (rolls: number[]) => {
      const n = Array(13).fill(0);
      for (const r of rolls) n[r]++;
      let dev = 0;
      for (let t = 2; t <= 12; t++) dev += Math.abs(n[t] - (ROLLS * (6 - Math.abs(t - 7))) / 36);
      return dev;
    };
    let shoeDev = 0;
    let randDev = 0;
    let exact = 0;
    const games = 300;
    let deck: number[] = [];
    const rng = new Rng(7);
    for (let g = 0; g < games; g++) {
      const shoeRolls: number[] = [];
      const randRolls: number[] = [];
      for (let i = 0; i < ROLLS; i++) {
        if (!deck.length) deck = freshDiceShoe(rng);
        const c = deck.pop()!;
        shoeRolls.push(Math.floor(c / 10) + (c % 10));
        randRolls.push(rng.int(6) + rng.int(6) + 2);
      }
      const d = spread(shoeRolls);
      if (d < 4) exact++;
      shoeDev += d;
      randDev += spread(randRolls);
    }
    expect(shoeDev).toBeLessThan(randDev * 0.8);
    expect(exact).toBeLessThan(games / 2);
  });
});

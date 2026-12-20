import { describe, expect, it } from 'vitest';
import { generateBoard, pips, tileNeighbors } from './board';
import { MAPS } from './maps';
import { Rng } from './rng';
import type { MapId, TerrainType } from './types';

const maps = Object.keys(MAPS) as MapId[];

describe('board generation', () => {
  for (const mapId of maps) {
    it(`${mapId}: every resource gets a fair share of the dice odds`, () => {
      let worst = Infinity;
      for (let seed = 1; seed <= 200; seed++) {
        const board = generateBoard(mapId, new Rng(seed));
        const sum: Partial<Record<TerrainType, number>> = {};
        const count: Partial<Record<TerrainType, number>> = {};
        let total = 0;
        let producing = 0;
        for (const t of board.tiles) {
          if (t.terrain === 'wasteland') {
            expect(t.number).toBeNull();
            continue;
          }
          // Gold is a single tile and never gets a 6 or 8; there's no share to compare.
          if (t.terrain === 'gold') {
            if (MAPS[mapId].goldNumber) expect(t.number).toBe(MAPS[mapId].goldNumber);
            else expect([6, 8]).not.toContain(t.number);
            continue;
          }
          sum[t.terrain] = (sum[t.terrain] ?? 0) + pips(t.number);
          count[t.terrain] = (count[t.terrain] ?? 0) + 1;
          total += pips(t.number);
          producing++;
          // 6s and 8s never touch.
          if (t.number === 6 || t.number === 8)
            for (const n of tileNeighbors(board, t.id)) expect([6, 8]).not.toContain(board.tiles[n].number);
        }
        for (const t of Object.keys(sum) as TerrainType[]) {
          const fair = (total * count[t]!) / producing;
          worst = Math.min(worst, sum[t]! / fair);
          // No resource is starved or flooded compared with its fair share.
          expect(sum[t]! / fair).toBeGreaterThan(0.8);
          expect(sum[t]! / fair).toBeLessThan(1.2);
        }
      }
      expect(worst).toBeGreaterThan(0.8);
    });
  }

  it('is deterministic for a seed', () => {
    expect(generateBoard('smallIsle', new Rng(42))).toEqual(generateBoard('smallIsle', new Rng(42)));
  });
});

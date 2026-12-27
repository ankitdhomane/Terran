import { describe, expect, it } from 'vitest';
import { TapGuard } from './tapGuard';

describe('double taps', () => {
  it('ignores a second tap on the same spot while a move is on its way and just after it lands', () => {
    const g = new TapGuard();
    expect(g.tap(100, 100, 0)).toBe(true);
    const done = g.move(0);
    expect(g.tap(104, 98, 200)).toBe(false);
    done(true, 900); // a slow connection
    expect(g.tap(104, 98, 1200)).toBe(false);
    expect(g.tap(104, 98, 1500)).toBe(true);
  });

  it('lets taps elsewhere through', () => {
    const g = new TapGuard();
    g.tap(100, 100, 0);
    g.move(0)(true, 50);
    expect(g.tap(100, 160, 100)).toBe(true);
  });

  it('lets you try again after a refused move, and never blocks taps that made no move', () => {
    const g = new TapGuard();
    g.tap(100, 100, 0);
    expect(g.tap(100, 100, 50)).toBe(true);
    g.move(50)(false, 80);
    expect(g.tap(100, 100, 100)).toBe(true);
  });

  it('gives up waiting for an answer that never comes', () => {
    const g = new TapGuard();
    g.tap(100, 100, 0);
    g.move(0);
    expect(g.tap(100, 100, 2900)).toBe(false);
    expect(g.tap(100, 100, 3100)).toBe(true);
  });
});

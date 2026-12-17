import type { GameView } from '@shared/engine';
import { RESOURCES, type GameState, type Player, type ResourceCounts } from '@shared/types';

/** The engine's query helpers take a GameState; the view has every field they read. */
export const asState = (v: GameView) => v as unknown as GameState;

export const affords = (p: Player, cost: Partial<ResourceCounts>) => RESOURCES.every((r) => p.hand[r] >= (cost[r] ?? 0));

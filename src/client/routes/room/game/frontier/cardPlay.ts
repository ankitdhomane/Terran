import { legalRaiderTiles, legalRoadSpots, legalTownSpots, type GameView } from '@shared/engine';
import { promoteBlocker, rampartSpots, wardensOf } from '@shared/frontier';
import { openRoads, schemeTargets, surveyorTiles, traderTiles } from '@shared/guildCards';
import type { CardParams, GameState, GuildCardId } from '@shared/types';
import type { Highlights } from '../board/BoardView';

/** What a card asks for in its dialog, before any taps on the board. */
export type DialogNeed = 'dice' | 'resource' | 'good' | 'pick' | 'victim' | 'richerVictim' | 'cardVictim' | 'wardenVictim';
/** What a card asks you to tap on the board, in order. */
export type BoardNeed = 'vertex' | 'vertices' | 'tiles' | 'tile' | 'edge' | 'rebuild';

export const DIALOG_NEEDS: Partial<Record<GuildCardId, DialogNeed>> = {
  foresight: 'dice',
  demand: 'resource',
  exchange: 'resource',
  scarcity: 'good',
  caravan: 'pick',
  broker: 'richerVictim',
  informant: 'cardVictim',
  defector: 'wardenVictim',
};

export const BOARD_NEEDS: Partial<Record<GuildCardId, BoardNeed>> = {
  mason: 'vertex',
  remedy: 'vertex',
  scheme: 'vertex',
  forge: 'vertices',
  surveyor: 'tiles',
  trader: 'tile',
  magistrate: 'tile',
  envoy: 'edge',
};

/** A card being aimed at the board. */
export interface CardAim {
  card: GuildCardId;
  params: CardParams;
  step: BoardNeed;
}

/** One line telling you what to tap. */
export const AIM_HINT: Record<BoardNeed, (card: GuildCardId) => string> = {
  vertex: (c) => (c === 'mason' ? 'Tap a Town for the free Rampart' : c === 'remedy' ? 'Tap the Village to upgrade' : "Tap the rival's warden to push away"),
  vertices: () => 'Tap up to 2 of your wardens to promote',
  tiles: () => 'Tap two number tiles to swap',
  tile: (c) => (c === 'trader' ? 'Tap a tile next to your buildings for the Trader' : 'Tap a tile for the Robber'),
  edge: () => 'Tap a road with an open end to remove it',
  rebuild: () => 'Tap where your road goes back, or skip',
};

/** Where on the board the current step can land. */
export function aimHighlights(v: GameView, me: string, aim: CardAim): Highlights {
  const s = v as unknown as GameState;
  switch (aim.step) {
    case 'vertex':
      if (aim.card === 'mason') return { vertices: rampartSpots(s, me) };
      if (aim.card === 'remedy') return { vertices: legalTownSpots(s, me) };
      return { vertices: schemeTargets(s, me) };
    case 'vertices':
      return { vertices: wardensOf(s, me).filter(([v]) => !promoteBlocker(s, me, v) && !(aim.params.vertices ?? []).includes(v)).map(([v]) => v) };
    case 'tiles': {
      // After the first token, only tokens with a different number get a bubble: swapping a 4 for a 4 does nothing.
      const picked = (aim.params.tiles ?? []) as number[];
      const first = picked.length ? s.board.tiles[picked[0]].number : null;
      return { tiles: surveyorTiles(s).filter((t) => !picked.includes(t) && (first === null || s.board.tiles[t].number !== first)) };
    }
    case 'tile':
      return { tiles: aim.card === 'trader' ? traderTiles(s, me) : legalRaiderTiles(s) };
    case 'edge':
      return { edges: openRoads(s) };
    case 'rebuild': {
      // Where the road could go once the removed one is gone.
      const without = structuredClone(s);
      delete without.roads[aim.params.edge!];
      const p = without.players.find((x) => x.id === me)!;
      p.roadsLeft++;
      return { edges: legalRoadSpots(without, me).filter((e) => e !== aim.params.edge) };
    }
  }
}

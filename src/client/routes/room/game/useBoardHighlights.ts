import { useMemo } from 'react';
import { legalRaiderTiles, legalRoadSpots, legalTownSpots, legalVillageSpots, type GameView } from '@shared/engine';
import { capitalSpots, losableTowns, moveSpots, pushTargets, rampartSpots, wardenSpots } from '@shared/frontier';
import { COSTS, type Player } from '@shared/types';
import type { Highlights } from './board/BoardView';
import { affords, asState } from './state';
import type { Mode } from './types';

/** What the board should highlight, and so what a tap on it can do. */
export function useBoardHighlights(v: GameView, me: Player, myTurn: boolean, myBuildWindow: boolean, mode: Mode, selected: number | null = null): Highlights {
  return useMemo(() => {
    const s = asState(v);
    // Frontier choices that come to you even off your turn.
    const owed = v.frontier?.pendingCapital;
    if (owed) return owed.player === me.id ? { vertices: capitalSpots(s, me.id) } : {};
    if (v.phase === 'raidLoss') return v.frontier?.pendingLoss.includes(me.id) ? { vertices: losableTowns(s, me.id) } : {};
    const ch = v.frontier?.cardChoice;
    if (v.phase === 'cardChoice' && ch?.queue[0] === me.id) {
      if (ch.kind === 'defector') return { vertices: Object.entries(v.frontier!.wardens).filter(([, w]) => w.owner === me.id).map(([k]) => Number(k)) };
      if (ch.kind === 'defectorPlace') return { vertices: wardenSpots(s, me.id) };
      return {};
    }
    if (v.phase === 'pushRelocate') return v.frontier?.displaced?.owner === me.id ? { vertices: wardenSpots(s, me.id) } : {};
    if (myBuildWindow && mode === 'warden') return { vertices: wardenSpots(s, me.id) };
    if (myBuildWindow && mode === 'rampart') return { vertices: rampartSpots(s, me.id) };
    if (myBuildWindow && mode === 'moveWarden' && selected !== null) return { vertices: moveSpots(s, me.id, selected) };
    if (myBuildWindow && mode === 'pushWarden' && selected !== null) return { vertices: pushTargets(s, me.id, selected) };
    if (v.phase === 'setup' && myTurn)
      return v.setupStep?.expect === 'village' ? { vertices: legalVillageSpots(s, me.id) } : { edges: legalRoadSpots(s, me.id) };
    if (v.phase === 'roadBuilding' && myTurn) return { edges: legalRoadSpots(s, me.id) };
    if (v.phase === 'moveRaider' && myTurn) return { tiles: legalRaiderTiles(s) };
    if (myBuildWindow && mode === 'road') return { edges: legalRoadSpots(s, me.id) };
    if (myBuildWindow && mode === 'village') return { vertices: legalVillageSpots(s, me.id) };
    if (myBuildWindow && mode === 'town') return { vertices: legalTownSpots(s, me.id) };
    if (myBuildWindow && mode === null) {
      // No build button picked: show every spot you can afford, so you can build straight from the board.
      const vertices = [
        ...(affords(me, COSTS.village) ? legalVillageSpots(s, me.id) : []),
        ...(affords(me, COSTS.town) ? legalTownSpots(s, me.id) : []),
      ];
      const edges = affords(me, COSTS.road) ? legalRoadSpots(s, me.id) : [];
      return { vertices, edges };
    }
    return {};
    // `me` and `s` are derived from `v`, so `v` covers them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, mode, myTurn, myBuildWindow, selected]);
}

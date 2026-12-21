import { createContext, useContext } from 'react';
import type { Series, Wish } from '@shared/protocol';

/** Room-level extras the player cards show: the room scoreboard and open trade wishes. */
export interface RoomExtras {
  series?: Series;
  wishes: Wish[];
  /** Server time minus local time, so wishes run out on time. */
  skew: number;
}

export const RoomExtrasContext = createContext<RoomExtras>({ wishes: [], skew: 0 });
export const useRoomExtras = () => useContext(RoomExtrasContext);

/** The player with the most wins in the room so far, if one is ahead of everyone else. */
export function seriesLeader(series?: Series): string | null {
  if (!series?.games) return null;
  const ranked = Object.entries(series.wins).sort((a, b) => b[1] - a[1]);
  return ranked.length && ranked[0][1] > (ranked[1]?.[1] ?? 0) ? ranked[0][0] : null;
}

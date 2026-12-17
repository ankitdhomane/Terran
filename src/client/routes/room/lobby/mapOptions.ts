import { MAPS } from '@shared/maps';
import type { GameSettings, MapId } from '@shared/types';

export const MAP_OPTIONS: { value: GameSettings['mapId']; label: string }[] = [
  { value: 'auto', label: 'Best fit for player count' },
  { value: 'random', label: 'Random' },
  ...(Object.keys(MAPS) as MapId[]).map((id) => ({
    value: id,
    label: `${MAPS[id].name} (${MAPS[id].minPlayers}–${MAPS[id].maxPlayers} players)`,
  })),
];

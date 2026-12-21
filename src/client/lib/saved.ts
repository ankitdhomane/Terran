// Things kept in this browser only: maps made in the map maker, the map being edited, and the host's
// named sets of room settings ("house rules").

import type { GameSettings } from '@shared/types';

const MAPS_KEY = 'terran.maps.v1';
const DRAFT_KEY = 'terran.maker.draft';
const RULES_KEY = 'terran.houseRules.v1';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: it just isn't kept.
  }
}

export interface SavedMap {
  name: string;
  code: string;
  savedAt: number;
}

export const loadMaps = (): SavedMap[] => read<SavedMap[]>(MAPS_KEY, []);

/** Saves a map under its name, replacing an older one with the same name. Newest first. */
export function saveMap(name: string, code: string): SavedMap[] {
  const maps = [{ name, code, savedAt: Date.now() }, ...loadMaps().filter((m) => m.name !== name)].slice(0, 30);
  write(MAPS_KEY, maps);
  return maps;
}

export function deleteMap(name: string): SavedMap[] {
  const maps = loadMaps().filter((m) => m.name !== name);
  write(MAPS_KEY, maps);
  return maps;
}

export const loadDraft = (): string | null => read<string | null>(DRAFT_KEY, null);
export const saveDraft = (code: string) => write(DRAFT_KEY, code);

export interface HouseRules {
  name: string;
  settings: GameSettings;
}

export const loadRules = (): HouseRules[] => read<HouseRules[]>(RULES_KEY, []);

export function saveRules(name: string, settings: GameSettings): HouseRules[] {
  const rules = [...loadRules().filter((r) => r.name !== name), { name, settings }].slice(-12);
  write(RULES_KEY, rules);
  return rules;
}

export function deleteRules(name: string): HouseRules[] {
  const rules = loadRules().filter((r) => r.name !== name);
  write(RULES_KEY, rules);
  return rules;
}

import type { Action } from '@shared/types';

/** Which build button is picked, if any. */
export type Mode = null | 'road' | 'village' | 'town' | 'warden' | 'rampart' | 'moveWarden' | 'pushWarden';

/** Which pop-up is open, if any. */
export type ModalKind = null | 'trade' | 'leave' | 'guilds' | 'guard' | 'roadBuilder' | 'windfall' | 'monopoly';

/** Sends a game action; `after` runs only if the server accepted it. */
export type Act = (a: Action, after?: () => void) => void;

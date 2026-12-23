import type { Action, Guild } from '@shared/types';

/** Which build button is picked, if any. */
export type Mode = null | 'road' | 'village' | 'town' | 'warden' | 'rampart' | 'moveWarden' | 'pushWarden' | `capital-${Guild}`;

/** The guild whose Capital you are placing, if that is what the next tap does. */
export const capitalGuild = (m: Mode): Guild | null => (m?.startsWith('capital-') ? (m.slice('capital-'.length) as Guild) : null);

/** Which pop-up is open, if any. */
export type ModalKind = null | 'trade' | 'leave' | 'guilds' | 'guard' | 'roadBuilder' | 'windfall' | 'monopoly';

/** Sends a game action; `after` runs only if the server accepted it. */
export type Act = (a: Action, after?: () => void) => void;

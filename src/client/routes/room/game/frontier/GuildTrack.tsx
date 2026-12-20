import type { GameView } from '@shared/engine';
import { GUILD_NAMES } from '@shared/frontier';
import { GUILDS, type Player } from '@shared/types';
import { GUILD_COLOR } from '@client/lib/resources';

/**
 * A player's level in each guild (a column of 5, filled from the bottom) and how many of their Guild cards
 * come from that guild's deck. Card backs are public; the cards themselves stay hidden.
 */
export function GuildTrack({ v, p }: { v: GameView; p: Player }) {
  const levels = p.frontier?.guilds;
  if (!levels) return null;
  const decks = v.guildCardDecks?.[p.id];
  const title = GUILDS.map((g) => `${GUILD_NAMES[g]}: level ${levels[g]}, ${decks?.[g] ?? 0} card${decks?.[g] === 1 ? '' : 's'}`).join('\n');
  return (
    <div className="guild-track" title={title}>
      {GUILDS.map((g) => (
        <div key={g} className="gt-col" style={{ '--gc': GUILD_COLOR[g] } as React.CSSProperties} data-guild={g} data-level={levels[g]}>
          <div className="gt-cells">
            {[1, 2, 3, 4, 5].map((n) => (
              <i key={n} className={n <= levels[g] ? 'on' : ''} />
            ))}
          </div>
          <span className={`gt-cards ${decks?.[g] ? 'has' : ''}`}>{decks?.[g] ?? 0}</span>
        </div>
      ))}
    </div>
  );
}

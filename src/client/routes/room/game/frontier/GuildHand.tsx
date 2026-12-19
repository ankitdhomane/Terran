import type { GameView } from '@shared/engine';
import { CARD_GUILD, CARD_NAMES, CARD_TEXT, cardBlocker } from '@shared/guildCards';
import type { GuildCardId, Player } from '@shared/types';
import { GUILD_COLOR } from '@client/lib/resources';
import { asState } from '../state';
import { GuildIcon } from './GuildIcon';

/** Your Guild cards, in the dock where Fortune cards sit in Classic. Point cards show as small badges. */
export function GuildHand(p: { v: GameView; me: Player; onPlay: (card: GuildCardId) => void }) {
  const { v, me } = p;
  const cards = me.frontier?.cards ?? [];
  const points = me.frontier?.pointCards ?? [];
  if (!cards.length && !points.length) return null;
  const s = asState(v);
  const over = cards.length > 4;
  return (
    <div className={`fortunes guild-hand ${over ? 'over' : ''}`}>
      {cards.map((card, i) => {
        const why = cardBlocker(s, me.id, card);
        return (
          <button
            key={`${card}-${i}`}
            className="fortune guild-card"
            style={{ '--rc': GUILD_COLOR[CARD_GUILD[card]] } as React.CSSProperties}
            onClick={() => p.onPlay(card)}
            title={`${CARD_NAMES[card]}: ${CARD_TEXT[card]}${why ? ` (${why})` : ''}`}
            data-ready={!why}
          >
            <span className="f-icon">
              <GuildIcon guild={CARD_GUILD[card]} />
            </span>
            <small>{CARD_NAMES[card]}</small>
          </button>
        );
      })}
      {points.map((card, i) => (
        <span key={`pt-${i}`} className="point-card" style={{ '--rc': GUILD_COLOR[CARD_GUILD[card]] } as React.CSSProperties} title={`${CARD_NAMES[card]}: +1 point`}>
          +1
          <small>{CARD_NAMES[card]}</small>
        </span>
      ))}
    </div>
  );
}

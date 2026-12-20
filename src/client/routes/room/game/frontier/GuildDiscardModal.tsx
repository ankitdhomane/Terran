import { CARD_GUILD, CARD_NAMES, CARD_TEXT } from '@shared/guildCards';
import type { Player } from '@shared/types';
import { Modal } from '@client/components/Modal';
import { GUILD_COLOR } from '@client/lib/resources';
import type { Act } from '../types';
import { GuildIcon } from './GuildIcon';

/** Holding 5 Guild cards: pick one to put back under its deck. */
export function GuildDiscardModal({ me, act, close }: { me: Player; act: Act; close?: () => void }) {
  const cards = me.frontier?.cards ?? [];
  return (
    <Modal title="Too many Guild cards" close={close}>
      <p className="muted">You can keep 4. Tap the one to give up.</p>
      <div className="fortunes guild-hand pick">
        {cards.map((c, i) => (
          <button
            key={i}
            className="fortune guild-card"
            title={CARD_TEXT[c]}
            style={{ '--rc': GUILD_COLOR[CARD_GUILD[c]] } as React.CSSProperties}
            onClick={() => act({ type: 'discardGuildCard', card: c }, close)}
          >
            <span className="f-icon">
              <GuildIcon guild={CARD_GUILD[c]} />
            </span>
            <small>{CARD_NAMES[c]}</small>
          </button>
        ))}
      </div>
    </Modal>
  );
}

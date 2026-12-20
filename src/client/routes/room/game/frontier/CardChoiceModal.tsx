import { useState } from 'react';
import type { GameView } from '@shared/engine';
import { GUILD_NAMES } from '@shared/frontier';
import { answerSize } from '@shared/guildCards';
import { GOODS, GUILDS, RESOURCES, type Card, type GameState } from '@shared/types';
import { Modal } from '@client/components/Modal';
import { ResCard } from '@client/components/ResCard';
import { GUILD_COLOR } from '@client/lib/resources';
import type { Act } from '../types';
import { GuildIcon } from './GuildIcon';

const TITLE = {
  exchange: (by: string) => `Exchange: give ${by} a good`,
  feast: (by: string) => `Feast: give ${by} cards`,
  unrest: () => 'Unrest: discard half your hand',
};
const HINT = {
  exchange: 'Pick the good you give. You get a resource back.',
  feast: 'Pick the cards you give.',
  unrest: 'Pick the cards you discard.',
};

/** Your own answer to an opponent's card: which of your cards to give or discard, or which Guild deck to draw from. */
export function CardChoiceModal({ v, act }: { v: GameView; act: Act }) {
  const ch = v.frontier!.cardChoice!;
  const me = v.players.find((p) => p.id === v.you)!;
  const by = v.players.find((p) => p.id === ch.by)!;
  const [take, setTake] = useState<Card[]>([]);

  if (ch.kind === 'deck') {
    const counts = v.deckCounts;
    const allEmpty = GUILDS.every((g) => !counts?.[g]);
    return (
      <Modal title="Defended! Draw a Guild card">
        <p className="muted">You tied as top defender. Pick the deck you draw from.</p>
        <div className="deck-pick">
          {GUILDS.map((g) => (
            <button
              key={g}
              className="fortune guild-card"
              style={{ '--rc': GUILD_COLOR[g] } as React.CSSProperties}
              disabled={!allEmpty && !counts?.[g]}
              onClick={() => act({ type: 'answerCard', guild: g })}
            >
              <span className="f-icon">
                <GuildIcon guild={g} />
              </span>
              <small>{GUILD_NAMES[g]}</small>
              <small className="deck-left">{counts?.[g] ?? 0} left</small>
            </button>
          ))}
        </div>
      </Modal>
    );
  }
  if (ch.kind !== 'exchange' && ch.kind !== 'feast' && ch.kind !== 'unrest') return null;

  const need = answerSize(v as unknown as GameState, me.id);
  const kinds: Card[] = ch.kind === 'exchange' ? [...GOODS] : [...RESOURCES, ...GOODS];
  const held = (c: Card) => (GOODS.includes(c as never) ? me.frontier!.goods[c as (typeof GOODS)[number]] : me.hand[c as (typeof RESOURCES)[number]]);
  const left = (c: Card) => held(c) - take.filter((t) => t === c).length;
  const send = (cards: Card[]) => act({ type: 'answerCard', cards });
  return (
    <Modal title={TITLE[ch.kind](by.name)}>
      <p className="muted">
        {HINT[ch.kind]} {need > 1 && `Tap a picked card again to put it back. ${take.length}/${need}`}
      </p>
      <div className="broker-cards">
        {kinds
          .filter((c) => held(c) > 0)
          .map((c) => (
            <button key={c} className="card-btn" disabled={left(c) <= 0 || take.length >= need} onClick={() => (need === 1 ? send([c]) : setTake([...take, c]))}>
              <ResCard r={c} count={left(c)} small />
            </button>
          ))}
      </div>
      {need > 1 && take.length > 0 && (
        <div className="broker-cards picked">
          {take.map((c, i) => (
            <button key={i} className="card-btn" onClick={() => setTake(take.filter((_, j) => j !== i))}>
              <ResCard r={c} small />
            </button>
          ))}
        </div>
      )}
      {need > 1 && (
        <div className="row modal-actions">
          <button className="primary" disabled={take.length !== need} onClick={() => send(take)}>
            {ch.kind === 'unrest' ? `Discard ${need}` : `Give ${need}`}
          </button>
        </div>
      )}
    </Modal>
  );
}

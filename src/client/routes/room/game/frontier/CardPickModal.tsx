import { useState } from 'react';
import type { GameView } from '@shared/engine';
import { CARD_GUILD, CARD_NAMES } from '@shared/guildCards';
import { GOODS, RESOURCES, type Card } from '@shared/types';
import { Modal } from '@client/components/Modal';
import { ResCard } from '@client/components/ResCard';
import { GUILD_COLOR } from '@client/lib/resources';
import type { Act } from '../types';
import { GuildIcon } from './GuildIcon';

/** Broker (take 2 of their resources or goods) and Informant (take 1 of their Guild cards). */
export function CardPickModal({ v, act }: { v: GameView; act: Act }) {
  const pick = v.frontier!.cardPick!;
  const victim = v.players.find((p) => p.id === pick.victim)!;
  const [take, setTake] = useState<Card[]>([]);
  if (pick.card === 'informant') {
    const cards = victim.frontier?.cards ?? [];
    return (
      <Modal title={`Informant: ${victim.name}'s cards`}>
        <p className="muted">Take one.</p>
        <div className="fortunes guild-hand pick">
          {cards.map((c, i) => (
            <button key={i} className="fortune guild-card" style={{ '--rc': GUILD_COLOR[CARD_GUILD[c]] } as React.CSSProperties} onClick={() => act({ type: 'pickCards', take: [c] })}>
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
  const held = (c: Card) => (GOODS.includes(c as never) ? victim.frontier!.goods[c as (typeof GOODS)[number]] : victim.hand[c as (typeof RESOURCES)[number]]);
  const total = [...RESOURCES, ...GOODS].reduce((n, c) => n + held(c), 0);
  const need = Math.min(2, total);
  const left = (c: Card) => held(c) - take.filter((t) => t === c).length;
  return (
    <Modal title={`Broker: ${victim.name}'s cards`}>
      <p className="muted">
        Take {need}. Tap a picked card again to put it back. {take.length}/{need}
      </p>
      <div className="broker-cards">
        {[...RESOURCES, ...GOODS]
          .filter((c) => held(c) > 0)
          .map((c) => (
            <button key={c} className="card-btn" disabled={left(c) <= 0 || take.length >= need} onClick={() => setTake([...take, c])}>
              <ResCard r={c} count={left(c)} small />
            </button>
          ))}
      </div>
      {take.length > 0 && (
        <div className="broker-cards picked">
          {take.map((c, i) => (
            <button key={i} className="card-btn" onClick={() => setTake(take.filter((_, j) => j !== i))}>
              <ResCard r={c} small />
            </button>
          ))}
        </div>
      )}
      <div className="row modal-actions">
        <button className="primary" disabled={take.length !== need} onClick={() => act({ type: 'pickCards', take })}>
          Take {need}
        </button>
      </div>
    </Modal>
  );
}

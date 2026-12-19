import { useState } from 'react';
import { countTotal, emptyCounts, type Player } from '@shared/types';
import { CountsPicker } from '@client/components/CountsPicker';
import { Modal } from '@client/components/Modal';
import type { Act } from '../types';

export function DiscardModal({ me, need, act }: { me: Player; need: number; act: Act }) {
  const [cards, setCards] = useState(emptyCounts());
  return (
    <Modal title={`Discard ${need} cards`}>
      <p className="muted">Tap your cards to pick which ones to give up.</p>
      <CountsPicker value={cards} onChange={setCards} max={me.hand} total={need} />
      <button className="primary" disabled={countTotal(cards) !== need} onClick={() => act({ type: 'discard', cards })}>
        Discard {countTotal(cards)}/{need}
      </button>
    </Modal>
  );
}

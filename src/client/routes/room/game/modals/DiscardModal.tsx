import { useState } from 'react';
import { GOODS, countGoods, countTotal, emptyCounts, emptyGoods, type Player } from '@shared/types';
import { CountsPicker } from '@client/components/CountsPicker';
import { ResCard } from '@client/components/ResCard';
import { Modal } from '@client/components/Modal';
import type { Act } from '../types';

export function DiscardModal({ me, need, act }: { me: Player; need: number; act: Act }) {
  const [cards, setCards] = useState(emptyCounts());
  const [goods, setGoods] = useState(emptyGoods());
  const picked = countTotal(cards) + countGoods(goods);
  const have = me.frontier?.goods;
  return (
    <Modal title={`Discard ${need} cards`}>
      <p className="muted">Tap your cards to pick which ones to give up.</p>
      <CountsPicker value={cards} onChange={setCards} max={me.hand} total={need - countGoods(goods)} />
      {have && countGoods(have) > 0 && (
        <div className="goods-pick">
          {GOODS.map((g) => (
            <span key={g} className="tp-cell">
              <ResCard r={g} count={goods[g] || undefined} dim={!have[g]} disabled={goods[g] >= have[g] || picked >= need} onClick={() => setGoods({ ...goods, [g]: goods[g] + 1 })} />
              <button className="minus" disabled={!goods[g]} onClick={() => setGoods({ ...goods, [g]: goods[g] - 1 })}>
                −
              </button>
            </span>
          ))}
        </div>
      )}
      <button className="primary" disabled={picked !== need} onClick={() => act(have ? { type: 'discard', cards, goods } : { type: 'discard', cards })}>
        Discard {picked}/{need}
      </button>
    </Modal>
  );
}

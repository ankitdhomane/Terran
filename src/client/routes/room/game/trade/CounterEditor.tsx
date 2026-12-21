import { useState } from 'react';
import type { Player } from '@shared/types';
import { ResCard } from '@client/components/ResCard';
import { heldOf, tradeCards, type CardCounts } from './cards';

export function CounterEditor({ me, base, onSend, onCancel }: { me: Player; base: { give: CardCounts; get: CardCounts }; onSend: (give: CardCounts, get: CardCounts) => void; onCancel: () => void }) {
  const cards = tradeCards(!!me.frontier);
  // From my side: I give what they asked for, and get what they offered.
  const [give, setGive] = useState({ ...base.get });
  const [get, setGet] = useState({ ...base.give });
  const total = (c: CardCounts) => cards.reduce((n, k) => n + c[k], 0);
  const row = (label: string, value: CardCounts, set: (c: CardCounts) => void, mine?: boolean) => (
    <div className="ce-row">
      <span className="tp-label">{label}</span>
      {cards.map((r) => (
        <div key={r} className="ce-cell">
          <ResCard r={r} small count={value[r] || undefined} dim={mine && !heldOf(me, r)} disabled={mine && value[r] >= heldOf(me, r)} onClick={() => set({ ...value, [r]: value[r] + 1 })} />
          <button className="minus" disabled={!value[r]} onClick={() => set({ ...value, [r]: value[r] - 1 })}>
            −
          </button>
        </div>
      ))}
    </div>
  );
  const ok = total(give) > 0 && total(get) > 0 && cards.every((r) => give[r] <= heldOf(me, r)) && !cards.some((r) => give[r] && get[r]);
  return (
    <div className="counter-editor">
      {row('You give', give, setGive, true)}
      {row('You get', get, setGet)}
      <div className="offer-buttons">
        <button className="sq" title="Back" onClick={onCancel}>
          ←
        </button>
        <button className="sq ok wide" disabled={!ok} onClick={() => onSend(give, get)}>
          Send counter
        </button>
      </div>
    </div>
  );
}

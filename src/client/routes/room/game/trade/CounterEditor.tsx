import { useState } from 'react';
import { RESOURCES, countTotal, type Player, type ResourceCounts } from '@shared/types';
import { ResCard } from '@client/components/ResCard';

export function CounterEditor({ me, base, onSend, onCancel }: { me: Player; base: { give: ResourceCounts; get: ResourceCounts }; onSend: (give: ResourceCounts, get: ResourceCounts) => void; onCancel: () => void }) {
  // From my side: I give what they asked for, and get what they offered.
  const [give, setGive] = useState({ ...base.get });
  const [get, setGet] = useState({ ...base.give });
  const row = (label: string, value: ResourceCounts, set: (c: ResourceCounts) => void, max?: ResourceCounts) => (
    <div className="ce-row">
      <span className="tp-label">{label}</span>
      {RESOURCES.map((r) => (
        <div key={r} className="ce-cell">
          <ResCard r={r} small count={value[r] || undefined} dim={!!max && !max[r]} disabled={!!max && value[r] >= max[r]} onClick={() => set({ ...value, [r]: value[r] + 1 })} />
          <button className="minus" disabled={!value[r]} onClick={() => set({ ...value, [r]: value[r] - 1 })}>
            −
          </button>
        </div>
      ))}
    </div>
  );
  const ok = countTotal(give) > 0 && countTotal(get) > 0 && RESOURCES.every((r) => give[r] <= me.hand[r]) && !RESOURCES.some((r) => give[r] && get[r]);
  return (
    <div className="counter-editor">
      {row('You give', give, setGive, me.hand)}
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

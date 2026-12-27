import { useEffect, useState, type ReactNode } from 'react';
import type { ResourceCounts } from '@shared/types';
import { ResCard } from '@client/components/ResCard';
import { costCards } from './buildCost';

/** How long the card stays up after a tap. */
const TAP_MS = 3000;

/**
 * Holds a build button and shows what the piece costs above it: on hover with a mouse, and on a tap when the
 * button is greyed out (a greyed-out button lets the tap through to this slot).
 */
export function BuildSlot(p: { name: string; note?: string; cost: Partial<ResourceCounts>; hand: ResourceCounts; status: string; disabled: boolean; children: ReactNode }) {
  const [hover, setHover] = useState(false);
  const [tapped, setTapped] = useState(0);
  useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => setTapped(0), TAP_MS);
    return () => clearTimeout(t);
  }, [tapped]);
  return (
    <div
      className="build-slot"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(false)}
      onClick={() => setTapped(p.disabled ? Date.now() : 0)}
    >
      {p.children}
      {(hover || tapped > 0) && (
        // After a tap the card takes the next tap itself and closes, so it never reaches End turn underneath.
        <div className={`cost-tip ${tapped ? 'tapped' : ''}`} role="status" onClick={(e) => (e.stopPropagation(), setTapped(0))}>
          <div className="ct-head">
            <b>{p.name}</b>
            {p.note && <small>{p.note}</small>}
          </div>
          <div className="ct-cards">
            {costCards(p.hand, p.cost).map((c, i) => (
              <ResCard key={i} r={c.r} small dim={!c.have} />
            ))}
          </div>
          <small>{p.status}</small>
        </div>
      )}
    </div>
  );
}

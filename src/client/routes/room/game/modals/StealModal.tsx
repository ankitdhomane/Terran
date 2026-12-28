import { useState } from 'react';
import type { GameView } from '@shared/engine';
import { Avatar } from '@client/components/Avatar';
import { Modal } from '@client/components/Modal';
import type { Act } from '../types';

/** Taps this soon (ms) after the choices open were meant for the board, so they don't rob anyone. */
const SETTLE_MS = 700;

/** Pick who to rob. On phones it opens at the bottom, away from the tile you just tapped. */
export function StealModal({ v, act }: { v: GameView; act: Act }) {
  const [openedAt] = useState(() => Date.now());
  const steal = (victim: string, e: React.MouseEvent) => {
    // Keyboard presses (detail 0) are always meant for the button.
    if (e.detail > 0 && Date.now() - openedAt < SETTLE_MS) return;
    act({ type: 'steal', victim });
  };
  return (
    <Modal title="Steal a card from…" className="steal-sheet">
      <div className="col">
        {v.stealCandidates.map((id) => {
          const p = v.players.find((x) => x.id === id)!;
          return (
            <button key={id} className="steal-btn" onClick={(e) => steal(id, e)}>
              <Avatar name={p.name} color={p.color} size={30} /> {p.name} <span className="muted">({v.handCounts[id]} cards)</span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

import type { GameView } from '@shared/engine';
import { Avatar } from '@client/components/Avatar';
import { Modal } from '@client/components/Modal';
import type { Act } from '../types';

export function StealModal({ v, act }: { v: GameView; act: Act }) {
  return (
    <Modal title="Steal a card from…">
      <div className="col">
        {v.stealCandidates.map((id) => {
          const p = v.players.find((x) => x.id === id)!;
          return (
            <button key={id} className="steal-btn" onClick={() => act({ type: 'steal', victim: id })}>
              <Avatar name={p.name} color={p.color} size={30} /> {p.name} <span className="muted">({v.handCounts[id]} cards)</span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

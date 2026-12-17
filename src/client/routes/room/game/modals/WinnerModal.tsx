import { useState } from 'react';
import type { GameView } from '@shared/engine';
import type { RoomInfo } from '@shared/protocol';
import { Modal } from '@client/components/Modal';
import { socket } from '@client/lib/socket';

export function WinnerModal({ v, room }: { v: GameView; room: RoomInfo }) {
  const winner = v.players.find((p) => p.id === v.winner)!;
  const ranked = [...v.players].sort((a, b) => v.points[b.id] - v.points[a.id]);
  const isHost = room.hostId === v.you;
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <Modal title={`🏆 ${winner.name} wins!`} close={() => setHidden(true)}>
      <ol>
        {ranked.map((p) => (
          <li key={p.id}>
            <span className="swatch" style={{ background: p.color }} /> {p.name}: {v.points[p.id]} points
          </li>
        ))}
      </ol>
      {isHost ? (
        <button className="primary big" onClick={() => socket.emit('newGame', () => {})}>
          Back to lobby for a new game
        </button>
      ) : (
        <p className="muted">The host can start a new game.</p>
      )}
    </Modal>
  );
}

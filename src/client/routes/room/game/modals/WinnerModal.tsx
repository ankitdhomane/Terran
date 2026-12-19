import { useState } from 'react';
import type { GameView } from '@shared/engine';
import type { RoomInfo } from '@shared/protocol';
import { Modal } from '@client/components/Modal';
import { socket } from '@client/lib/socket';
import { Icon } from '@client/components/Icon';

export function WinnerModal({ v, room }: { v: GameView; room: RoomInfo }) {
  const winner = v.players.find((p) => p.id === v.winner)!;
  const ranked = [...v.players].sort((a, b) => v.points[b.id] - v.points[a.id]);
  // If the host has left, anyone still here can start the next game (the server hands them the host role).
  const hostGone = !room.members.find((m) => m.id === room.hostId)?.connected;
  const isHost = room.hostId === v.you || hostGone;
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState('');
  if (hidden) return null;
  return (
    <Modal title={`${winner.name} wins!`} close={() => setHidden(true)}>
      <ol>
        {ranked.map((p) => (
          <li key={p.id}>
            <span className="swatch" style={{ background: p.color }} /> {p.name}: {v.points[p.id]} points
          </li>
        ))}
      </ol>
      {isHost ? (
        <div className="col">
          <button className="primary big" onClick={() => socket.emit('rematch', false, (r) => setError(r.ok ? '' : r.error))}>
            <Icon name="refresh" small /> Play again (new map)
          </button>
          <button className="big" onClick={() => socket.emit('rematch', true, (r) => setError(r.ok ? '' : r.error))}>
            <Icon name="map" small /> Replay the same map
          </button>
          <button onClick={() => socket.emit('newGame', (r) => setError(r.ok ? '' : r.error))}>Back to lobby to change settings</button>
          {error && <div className="error">{error}</div>}
        </div>
      ) : (
        <p className="muted">Waiting for the host to start the next game…</p>
      )}
    </Modal>
  );
}

import type { GameView } from '@shared/engine';
import type { Player } from '@shared/types';
import { Avatar } from '@client/components/Avatar';

/** Your own seat, big and in your colour, so you always know which pieces are yours. */
export function MeCard({ v, me }: { v: GameView; me: Player }) {
  const myTurn = v.players[v.current].id === me.id;
  return (
    <div className={`me-card ${myTurn ? 'turn' : ''}`} style={{ '--pc': me.color } as React.CSSProperties} title={`You are ${me.name}`}>
      <div className="me-who">
        <span className="me-ring">
          <Avatar name={me.name} color={me.color} size={52} />
        </span>
        <span className="me-vp" title="Your victory points">
          {v.points[me.id]}
        </span>
      </div>
      <div className="me-main">
        <div className="me-name">
          <span className="me-you">YOU</span>
          {me.name}
        </div>
        <div className="me-pieces">
          <svg viewBox="0 0 24 24" className="me-piece" aria-hidden>
            <path d="M5 20V11l7-7 7 7v9z" />
          </svg>
          <span className="me-colour-name">your colour</span>
        </div>
      </div>
    </div>
  );
}

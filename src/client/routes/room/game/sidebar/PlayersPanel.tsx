import type { GameView } from '@shared/engine';
import type { RoomInfo } from '@shared/protocol';
import { Avatar } from '@client/components/Avatar';

export function PlayersPanel({ v, acting, members, hidden }: { v: GameView; acting: string[]; members: RoomInfo['members']; hidden: boolean }) {
  // Show everyone else first, and yourself last, closest to your hand.
  const order = [...v.players.filter((p) => p.id !== v.you), ...v.players.filter((p) => p.id === v.you)];
  return (
    <ul className={`players ${hidden ? 'tab-hidden' : ''}`}>
      {order.map((p) => {
        const i = v.players.indexOf(p);
        const online = members.find((m) => m.id === p.id)?.connected ?? false;
        const isCurrent = i === v.current;
        return (
          <li
            key={p.id}
            data-player={p.id}
            className={`pcard ${isCurrent ? 'current' : ''} ${p.id === v.you ? 'me' : ''} ${online ? '' : 'away'}`}
            style={{ '--pc': p.color } as React.CSSProperties}
          >
            <div className="pcard-who">
              <Avatar name={p.name} color={p.color} size={40} />
              <span className="vp" title="Victory points">
                {v.points[p.id]}
              </span>
            </div>
            <div className="pcard-main">
              <div className="pname">
                {p.name}
                {p.id === v.you && <span className="tag">you</span>}
                {!online && <span className="tag off">offline</span>}
                {acting.includes(p.id) && <span className="tag act">{isCurrent ? 'playing' : 'deciding'}</span>}
              </div>
              <div className="stats">
                <span className="stat" title="Resource cards" data-player-cards={p.id}>
                  <span className="mini-card res" />
                  {v.handCounts[p.id]}
                </span>
                <span className="stat" title="Fortune cards">
                  <span className="mini-card fort" />
                  {v.fortuneCounts[p.id]}
                </span>
                <span className={`stat ${v.strongestGuard === p.id ? 'award' : ''}`} title={v.strongestGuard === p.id ? 'Strongest Guard (+2 points)' : 'Guards played'}>
                  🛡️ {p.guardsPlayed}
                </span>
                <span className={`stat ${v.grandRoute === p.id ? 'award' : ''}`} title={v.grandRoute === p.id ? 'Grand Route (+2 points)' : 'Longest road'}>
                  🛤️ {p.longestRoad}
                </span>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

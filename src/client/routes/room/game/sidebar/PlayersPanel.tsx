import type { GameView } from '@shared/engine';
import type { RoomInfo } from '@shared/protocol';
import type { Player } from '@shared/types';
import { Avatar } from '@client/components/Avatar';
import { Icon } from '@client/components/Icon';
import { defenceOf, discardLimitFor } from '@shared/frontier';
import { asState } from '../state';
import { GuildTrack } from '../frontier/GuildTrack';
import { seriesLeader, useRoomExtras } from '../roomContext';
import { ResIcon } from '@client/components/ResIcon';

type Members = RoomInfo['members'];

/** One player's card: avatar with points, name and tags, and public stats. `big` is used for your own seat. */
export function PlayerCard({ v, p, acting, members, big }: { v: GameView; p: Player; acting: string[]; members: Members; big?: boolean }) {
  const i = v.players.indexOf(p);
  const online = members.find((m) => m.id === p.id)?.connected ?? false;
  const isCurrent = i === v.current;
  // Ramparts (Frontier) raise a player's limit by 2 each.
  const limit = discardLimitFor(asState(v), p.id);
  const { series, wishes, skew } = useRoomExtras();
  const wins = series?.wins[p.id] ?? 0;
  const leads = seriesLeader(series) === p.id;
  const wish = wishes.find((w) => w.player === p.id && w.until > Date.now() + skew);
  return (
    <li
      data-player={p.id}
      className={`pcard ${big ? 'big' : ''} ${isCurrent ? 'current' : ''} ${p.id === v.you ? 'me' : ''} ${online ? '' : 'away'}`}
      style={{ '--pc': p.color } as React.CSSProperties}
    >
      <div className="pcard-who">
        <Avatar name={p.name} color={p.color} size={big ? 56 : 40} />
        <span className="vp" title="Victory points">
          {v.points[p.id]}
        </span>
        {leads && (
          <span className="series-crown" title={`Leads the room: ${wins} win${wins === 1 ? '' : 's'}`}>
            <Icon name="crown" small />
          </span>
        )}
        {wish && (
          <span className="wish-bubble" title={`${p.name} needs this card`}>
            <small>needs</small>
            <ResIcon r={wish.card} />
          </span>
        )}
        {/* Point-giving pieces a player holds sit beside their picture, like cards on the table. */}
        <span className="pbadges">
          {v.frontier?.trader?.owner === p.id && (
            <span className="pbadge trader" title="Holds the Trader (+1 point, 2:1 trades for its tile)">
              <svg viewBox="-12 -13 24 24" aria-hidden="true">
                <path d="M-10,-2 L0,-11 L10,-2 Z" fill="#fff" />
                <rect x={-7.5} y={-2} width={15} height={11} rx={1.5} fill="#fff" />
                <rect x={-3} y={3} width={6} height={6} fill="#c98a14" />
              </svg>
            </span>
          )}
          {v.grandRoute === p.id && (
            <span className="pbadge route" title="Grand Route (+2 points)">
              <Icon name="route" small />
            </span>
          )}
          {v.strongestGuard === p.id && (
            <span className="pbadge robbers" title="Most Robbers (+2 points)">
              <Icon name="shield" small />
            </span>
          )}
        </span>
      </div>
      <div className="pcard-main">
        <div className="pname">
          {p.name}
          {p.id === v.you && <span className="tag">you</span>}
          {!online && <span className="tag off">offline</span>}
          {v.buildRequests?.includes(p.id) && (
            <span className="tag flag" title="Builds when this turn ends">
              <Icon name="flag" small />
            </span>
          )}
          {acting.includes(p.id) && <span className="tag act">{isCurrent ? 'playing' : 'deciding'}</span>}
        </div>
        <div className="stats">
          {v.handCounts[p.id] > limit ? (
            <span className="stat over" title={`More than ${limit} cards: at risk on a 7`} data-player-cards={p.id}>
              <span className="mini-card res" />
              {v.handCounts[p.id]}
              <b className="over-mark">!</b>
            </span>
          ) : (
            <span className="stat" title={v.frontier ? 'Resource cards and goods' : 'Resource cards'} data-player-cards={p.id}>
              <span className="mini-card res" />
              {v.handCounts[p.id]}
            </span>
          )}
          {v.frontier ? (
            <>
              <span className="stat" title="Active warden strength">
                <Icon name="shield" small /> {defenceOf(asState(v), p.id)}
              </span>
              <span className={`stat ${p.frontier?.shields ? 'award' : ''}`} title="Shields of Terran (+1 point each)">
                <Icon name="trophy" small /> {p.frontier?.shields ?? 0}
              </span>
              <span className="stat" title={`Guild cards${p.frontier?.pointCards?.length ? `, plus ${p.frontier.pointCards.length} point card(s) shown` : ''}${v.frontier.trader?.owner === p.id ? ', and the Trader (+1)' : ''}`}>
                <span className="mini-card guild" />
                {v.guildCardCounts?.[p.id] ?? 0}
                {(p.frontier?.pointCards?.length ?? 0) + (v.frontier.trader?.owner === p.id ? 1 : 0) > 0 && (
                  <b className="pt-mark">+{(p.frontier?.pointCards?.length ?? 0) + (v.frontier.trader?.owner === p.id ? 1 : 0)}</b>
                )}
              </span>
            </>
          ) : (
            <>
              <span className="stat" title="Fortune cards">
                <span className="mini-card fort" />
                {v.fortuneCounts[p.id]}
              </span>
              <span className={`stat ${v.strongestGuard === p.id ? 'award' : ''}`} title={v.strongestGuard === p.id ? 'Most Robbers (+2 points)' : 'Robber cards played'}>
                <Icon name="shield" small /> {p.guardsPlayed}
              </span>
            </>
          )}
          <span className={`stat ${v.grandRoute === p.id ? 'award' : ''}`} title={v.grandRoute === p.id ? 'Grand Route (+2 points)' : 'Longest road'}>
            <Icon name="route" small /> {p.longestRoad}
          </span>
        </div>
      </div>
      {v.frontier && <GuildTrack v={v} p={p} />}
    </li>
  );
}

/**
 * Every player in turn order, starting with whoever plays after you, so the list reads top to bottom and
 * ends with you. On desktop your own card is hidden here because it sits just below, in the bottom-right
 * corner (see MeCard); on phones everyone is in this strip.
 */
export function PlayersPanel({ v, acting, members }: { v: GameView; acting: string[]; members: Members }) {
  const mine = Math.max(0, v.players.findIndex((p) => p.id === v.you));
  const ordered = v.players.map((_, i) => v.players[(mine + 1 + i) % v.players.length]);
  return (
    <ul className="players">
      {ordered.map((p) => (
        <PlayerCard key={p.id} v={v} p={p} acting={acting} members={members} />
      ))}
    </ul>
  );
}

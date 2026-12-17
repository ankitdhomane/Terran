import type { GameView } from '@shared/engine';
import type { RoomInfo } from '@shared/protocol';
import type { Player } from '@shared/types';
import { PlayerCard } from '../sidebar/PlayersPanel';

/** Your own seat: a bigger player card in the bottom-right corner, beside the dock, in your colour. */
export function MeCard({ v, me, acting, members }: { v: GameView; me: Player; acting: string[]; members: RoomInfo['members'] }) {
  return (
    <section className="me-seat" aria-label="You">
      <ul className="me-seat-list">
        <PlayerCard v={v} p={me} acting={acting} members={members} big />
      </ul>
    </section>
  );
}

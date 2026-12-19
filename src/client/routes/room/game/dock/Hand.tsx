import { RESOURCES, countTotal, type Player } from '@shared/types';
import { ResCard } from '@client/components/ResCard';

/** Your resource cards. The row turns red while you hold more than the discard limit, so a 7 would cost you half. */
export function Hand({ me, limit }: { me: Player; limit: number }) {
  const over = countTotal(me.hand) > limit;
  return (
    <div className={`hand ${over ? 'over' : ''}`} title={over ? `More than ${limit} cards: you'll discard half if a 7 is rolled` : undefined}>
      {RESOURCES.map((r) => (
        <ResCard key={r} r={r} count={me.hand[r]} dim={!me.hand[r]} slot={r} />
      ))}
    </div>
  );
}

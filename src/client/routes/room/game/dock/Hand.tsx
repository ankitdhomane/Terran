import { GOODS, RESOURCES, type Player } from '@shared/types';
import { ResCard } from '@client/components/ResCard';

export function Hand({ me }: { me: Player }) {
  const goods = me.frontier?.goods;
  return (
    <div className="hand">
      {RESOURCES.map((r) => (
        <ResCard key={r} r={r} count={me.hand[r]} dim={!me.hand[r]} slot={r} />
      ))}
      {goods && (
        <span className="hand-goods">
          {GOODS.map((g) => (
            <ResCard key={g} r={g} count={goods[g]} dim={!goods[g]} slot={g} />
          ))}
        </span>
      )}
    </div>
  );
}

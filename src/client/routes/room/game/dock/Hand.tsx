import { RESOURCES, type Player } from '@shared/types';
import { ResCard } from '@client/components/ResCard';

export function Hand({ me }: { me: Player }) {
  return (
    <div className="hand">
      {RESOURCES.map((r) => (
        <ResCard key={r} r={r} count={me.hand[r]} dim={!me.hand[r]} slot={r} />
      ))}
    </div>
  );
}

import type { Player } from '@shared/types';
import { Avatar } from '@client/components/Avatar';
import { ResCard } from '@client/components/ResCard';

import { tradeCards, type CardCounts } from './cards';

export function OfferRow({ who, dir, counts }: { who: Player; dir: 'in' | 'out'; counts: CardCounts }) {
  return (
    <div className="offer-row">
      <Avatar name={who.name} color={who.color} size={34} />
      <span className={`arrow ${dir}`} title={dir === 'in' ? 'You receive' : 'You give'}>
        {dir === 'in' ? '⬇' : '⬆'}
      </span>
      <span className="offer-cards">
        {tradeCards(true).filter((r) => counts[r] > 0).map((r) => (
          <ResCard key={r} r={r} small count={counts[r]} />
        ))}
      </span>
    </div>
  );
}

/** Small +/- card pickers used to write a counter-offer. */

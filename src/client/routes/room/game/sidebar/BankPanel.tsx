import type { GameView } from '@shared/engine';
import { GOODS, RESOURCES } from '@shared/types';
import { ResCard } from '@client/components/ResCard';
import { Icon } from '@client/components/Icon';
import { FortuneIcon } from '@client/components/ArtIcon';

export function BankPanel({ v, className = '' }: { v: GameView; className?: string }) {
  return (
    <div className={`bank-panel ${className}`} title="Cards left in the bank">
      <span className="bank-label">
        <Icon name="bank" small /> Bank
      </span>
      {RESOURCES.map((r) => (
        <ResCard key={r} r={r} small count={v.bank ? v.bank[r] : undefined} />
      ))}
      {v.frontier ? (
        GOODS.map((g) => <ResCard key={g} r={g} small count={v.bank ? v.frontier!.goodsBank[g] : undefined} />)
      ) : (
        <span className="rescard small fortune-back" title="Fortune cards left">
          <span className="rc-icon">
            <FortuneIcon card="victoryPoint" />
          </span>
          <b className="rc-count">{v.fortuneDeckCount}</b>
        </span>
      )}
    </div>
  );
}

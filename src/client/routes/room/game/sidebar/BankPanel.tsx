import type { GameView } from '@shared/engine';
import { RESOURCES } from '@shared/types';
import { ResCard } from '@client/components/ResCard';

export function BankPanel({ v, hidden }: { v: GameView; hidden: boolean }) {
  return (
    <div className={`bank-panel ${hidden ? 'tab-hidden' : ''}`} title="Cards left in the bank">
      <span className="bank-label">🏦 Bank</span>
      {RESOURCES.map((r) => (
        <ResCard key={r} r={r} small count={v.bank ? v.bank[r] : undefined} />
      ))}
      <span className="rescard small fortune-back" title="Fortune cards left">
        <span className="rc-icon">✦</span>
        <b className="rc-count">{v.fortuneDeckCount}</b>
      </span>
    </div>
  );
}

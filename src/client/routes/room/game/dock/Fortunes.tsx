import type { GameView } from '@shared/engine';
import type { FortuneType, Player } from '@shared/types';
import { FORTUNE_INFO } from '@client/lib/resources';
import { FortuneIcon } from '@client/components/ArtIcon';
import type { Act, ModalKind } from '../types';

export function Fortunes(p: { v: GameView; me: Player; myTurn: boolean; act: Act; openModal: (m: ModalKind) => void }) {
  const { v, me } = p;
  // Cards of one kind stack into one card with a count, like resource cards. Cards bought this turn
  // stack separately, since they can't be played yet.
  const all: { card: FortuneType; fresh: boolean; count: number }[] = [];
  const add = (card: FortuneType, fresh: boolean) => {
    const same = all.find((x) => x.card === card && x.fresh === fresh);
    if (same) same.count++;
    else all.push({ card, fresh, count: 1 });
  };
  me.fortunes.forEach((c) => add(c, false));
  me.newFortunes.forEach((c) => add(c, true));
  if (!all.length) return null;
  const canPlay = (card: FortuneType, fresh: boolean) => {
    if (fresh || !p.myTurn || v.fortunePlayedThisTurn || card === 'victoryPoint') return false;
    if (card === 'guard') return v.phase === 'roll' || v.phase === 'main';
    return v.phase === 'main';
  };
  // Every card asks for confirmation first (see FortuneModal).
  const play = (card: FortuneType) => {
    if (card !== 'victoryPoint') p.openModal(card);
  };
  return (
    <div className="fortunes">
      {all.map(({ card, fresh, count }) => (
        <button
          key={`${card}-${fresh}`}
          className={`fortune ${fresh ? 'fresh' : ''}`}
          disabled={!canPlay(card, fresh)}
          onClick={() => play(card)}
          title={FORTUNE_INFO[card].text + (fresh ? ' (playable next turn)' : '')}
        >
          <span className="f-icon">
            <FortuneIcon card={card} />
          </span>
          <small>{FORTUNE_INFO[card].name}</small>
          {fresh && <em>new</em>}
          <span className="rc-count">{count}</span>
        </button>
      ))}
    </div>
  );
}

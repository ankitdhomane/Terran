import type { GameView } from '@shared/engine';
import type { FortuneType, Player } from '@shared/types';
import { FORTUNE_INFO } from '@client/lib/resources';
import { FortuneIcon } from '@client/components/ArtIcon';
import type { Act, ModalKind } from '../types';

/** Small hint in the card's corner, like on a printed card. */
const TAG: Partial<Record<FortuneType, string>> = { victoryPoint: '+1', roadBuilder: '×2', windfall: '×2', monopoly: 'all' };

export function Fortunes(p: { v: GameView; me: Player; myTurn: boolean; act: Act; openModal: (m: ModalKind) => void }) {
  const { v, me } = p;
  const all: { card: FortuneType; fresh: boolean }[] = [
    ...me.fortunes.map((card) => ({ card, fresh: false })),
    ...me.newFortunes.map((card) => ({ card, fresh: true })),
  ];
  if (!all.length) return null;
  const canPlay = (card: FortuneType, fresh: boolean) => {
    if (fresh || !p.myTurn || v.fortunePlayedThisTurn || card === 'victoryPoint') return false;
    if (card === 'guard') return v.phase === 'roll' || v.phase === 'main';
    return v.phase === 'main';
  };
  const play = (card: FortuneType) => {
    if (card === 'guard') p.act({ type: 'playGuard' });
    if (card === 'roadBuilder') p.act({ type: 'playRoadBuilder' });
    if (card === 'windfall') p.openModal('windfall');
    if (card === 'monopoly') p.openModal('monopoly');
  };
  return (
    <div className="fortunes">
      {all.map(({ card, fresh }, i) => (
        <button
          key={i}
          className={`fortune ${fresh ? 'fresh' : ''}`}
          disabled={!canPlay(card, fresh)}
          onClick={() => play(card)}
          title={FORTUNE_INFO[card].text + (fresh ? ' (playable next turn)' : '')}
        >
          {TAG[card] && <span className="f-tag">{TAG[card]}</span>}
          <span className="f-icon">
            <FortuneIcon card={card} />
          </span>
          <small>{FORTUNE_INFO[card].name}</small>
          {fresh && <em>new</em>}
        </button>
      ))}
    </div>
  );
}

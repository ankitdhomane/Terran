import { useState } from 'react';
import type { GameView } from '@shared/engine';
import type { FortuneType, Resource } from '@shared/types';
import { FortuneIcon } from '@client/components/ArtIcon';
import { Modal } from '@client/components/Modal';
import { ResourceChoice } from '@client/components/ResourceChoice';
import { FORTUNE_INFO, RES_NAME } from '@client/lib/resources';
import type { Act } from '../types';

export type PlayableFortune = Exclude<FortuneType, 'victoryPoint'>;

/**
 * Asks once more before a Fortune card is played: shows what the card does, lets you make any
 * choices it needs, and only plays it when you tap Play.
 */
export function FortuneModal({ card, v, act, close }: { card: PlayableFortune; v: GameView; act: Act; close: () => void }) {
  const [picks, setPicks] = useState<Resource[]>([]);
  const info = FORTUNE_INFO[card];
  const need = card === 'windfall' ? 2 : card === 'monopoly' ? 1 : 0;
  const ready = picks.length === need;
  const pick = (r: Resource) => setPicks(need === 1 ? [r] : picks.length >= need ? [r] : [...picks, r]);
  const play = () => {
    if (card === 'guard') act({ type: 'playGuard' }, close);
    if (card === 'roadBuilder') act({ type: 'playRoadBuilder' }, close);
    if (card === 'monopoly') act({ type: 'playMonopoly', resource: picks[0] }, close);
    if (card === 'windfall') act({ type: 'playWindfall', resources: [picks[0], picks[1]] }, close);
  };
  return (
    <Modal title={`Play ${info.name}?`} close={close}>
      <div className="fortune-confirm">
        <span className="f-icon big">
          <FortuneIcon card={card} />
        </span>
        <p>{info.text}.</p>
      </div>
      {need > 0 && (
        <>
          <p className="muted">
            {card === 'monopoly' ? 'Pick the resource to take from everyone.' : 'Pick 2 cards (the same one twice is fine).'}
            {picks.length > 0 && <b> {picks.map((r) => RES_NAME[r]).join(' + ')}</b>}
          </p>
          <ResourceChoice
            selected={picks}
            onPick={pick}
            disabled={card === 'windfall' ? (r) => (v.bank ? v.bank[r] < 1 + (picks.length === 1 && picks[0] === r ? 1 : 0) : false) : undefined}
          />
        </>
      )}
      <div className="row modal-actions">
        <button onClick={close}>Cancel</button>
        <button className="primary" disabled={!ready} onClick={play}>
          Play {info.name}
        </button>
      </div>
    </Modal>
  );
}

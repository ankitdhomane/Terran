import type { GameView } from '@shared/engine';
import { RESOURCES } from '@shared/types';
import { ResourceChoice } from '@client/components/ResourceChoice';
import { Modal } from '@client/components/Modal';
import type { Act } from '../types';

/** Gold pays cards of your choice, one pick at a time. */
export function GoldModal({ v, act, left }: { v: GameView; act: Act; left: number }) {
  return (
    <Modal title={v.catchUp === v.you ? 'Catch-up card' : 'Gold'}>
      <p className="muted">
        {v.catchUp === v.you
          ? 'You placed your first Village last, so you get 1 card of your choice.'
          : `Your Gold tile pays out. Pick ${left > 1 ? `${left} cards` : '1 card'} of your choice.`}
      </p>
      <ResourceChoice onPick={(resource) => act({ type: 'takeGold', resource })} disabled={(r) => !!v.bank && v.bank[r] < 1 && RESOURCES.some((x) => v.bank![x] > 0)} />
    </Modal>
  );
}

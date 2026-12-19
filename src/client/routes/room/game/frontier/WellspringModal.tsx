import type { GameView } from '@shared/engine';
import { RESOURCES } from '@shared/types';
import { ResourceChoice } from '@client/components/ResourceChoice';
import { Modal } from '@client/components/Modal';
import type { Act } from '../types';

export function WellspringModal({ v, act }: { v: GameView; act: Act }) {
  return (
    <Modal title="Wellspring">
      <p className="muted">That roll gave you nothing, so your Learning guild gives you 1 resource of your choice.</p>
      <ResourceChoice onPick={(resource) => act({ type: 'takeWellspring', resource })} disabled={(r) => !!v.bank && v.bank[r] < 1 && RESOURCES.some((x) => v.bank![x] > 0)} />
    </Modal>
  );
}

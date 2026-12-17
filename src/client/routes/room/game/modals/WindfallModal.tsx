import { useState } from 'react';
import type { GameView } from '@shared/engine';
import type { Resource } from '@shared/types';
import { Modal } from '@client/components/Modal';
import { ResourceChoice } from '@client/components/ResourceChoice';
import { RES_ICON } from '@client/lib/resources';
import type { Act } from '../types';

export function WindfallModal({ v, act, close }: { v: GameView; act: Act; close: () => void }) {
  const [first, setFirst] = useState<Resource | null>(null);
  return (
    <Modal title={first ? `Windfall: ${RES_ICON[first]} and…` : 'Windfall: pick 2 resources'} close={close}>
      <ResourceChoice
        disabled={(r) => (v.bank ? v.bank[r] < (first === r ? 2 : 1) : false)}
        onPick={(r) => (first ? act({ type: 'playWindfall', resources: [first, r] }, close) : setFirst(r))}
      />
    </Modal>
  );
}

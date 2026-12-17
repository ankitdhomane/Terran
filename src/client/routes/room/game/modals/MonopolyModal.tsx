import { Modal } from '@client/components/Modal';
import { ResourceChoice } from '@client/components/ResourceChoice';
import type { Act } from '../types';

export function MonopolyModal({ act, close }: { act: Act; close: () => void }) {
  return (
    <Modal title="Monopoly: pick a resource" close={close}>
      <ResourceChoice onPick={(r) => act({ type: 'playMonopoly', resource: r }, close)} />
    </Modal>
  );
}

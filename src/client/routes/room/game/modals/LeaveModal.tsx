import { Modal } from '@client/components/Modal';
import { leaveGame } from '../browser';

export function LeaveModal({ code, close }: { code: string; close: () => void }) {
  return (
    <Modal title="Leave this game?" close={close}>
      <p>
        You will be marked offline and your turns will be played automatically when the timer runs out. You can come back with room code <b>{code}</b> while the game is still running.
      </p>
      <div className="row">
        <button className="danger grow" onClick={leaveGame}>
          Leave game
        </button>
        <button className="grow" onClick={close}>
          Stay
        </button>
      </div>
    </Modal>
  );
}

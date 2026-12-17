import { Icon } from '@client/components/Icon';
import { toggleFullscreen } from '../browser';

/** The thin bar on the left: leave, full screen and the room code. */
export function Rail({ code, onLeave }: { code: string; onLeave: () => void }) {
  return (
    <nav className="rail">
      <button className="rail-btn leave" title="Leave game" onClick={onLeave}>
        <Icon name="leave" />
        <span>Leave</span>
      </button>
      <button className="rail-btn" title="Full screen" onClick={toggleFullscreen}>
        <Icon name="fullscreen" />
        <span>Full screen</span>
      </button>
      <div className="rail-code" title="Room code">
        <small>Room</small>
        {code}
      </div>
    </nav>
  );
}

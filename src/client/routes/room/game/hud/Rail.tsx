import type { ReactNode } from 'react';
import { Icon } from '@client/components/Icon';
import { useMuted } from '@client/lib/sound';
import { toggleFullscreen } from '../browser';

/** The thin bar on the left: leave, full screen, sound on/off and the room code. */
export function Rail({ code, onLeave, children }: { code: string; onLeave: () => void; children?: ReactNode }) {
  const [muted, setMuted] = useMuted();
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
      <button className={`rail-btn ${muted ? 'off' : ''}`} title={muted ? 'Turn sound on' : 'Turn sound off'} aria-pressed={!muted} onClick={() => setMuted(!muted)}>
        <Icon name={muted ? 'soundOff' : 'soundOn'} />
        <span>{muted ? 'Muted' : 'Sound'}</span>
      </button>
      {children}
      <div className="rail-code" title="Room code">
        <small>Room</small>
        {code}
      </div>
    </nav>
  );
}

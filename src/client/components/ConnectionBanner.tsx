import { useEffect, useState } from 'react';
import type { ServerState } from '@client/lib/socket';

/** After this long without a connection, the banner offers a Reconnect button instead of only waiting. */
const SHOW_BUTTON_AFTER_MS = 4000;

/**
 * The strip at the top of the screen when something is wrong with the connection:
 * the server can't be reached, or we couldn't get back into our room after a reload.
 */
export function ConnectionBanner({ server }: { server: ServerState }) {
  const { connected, rejoinProblem, reconnect, dismissRejoinProblem } = server;
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    if (connected) return;
    const t = setTimeout(() => setSlow(true), SHOW_BUTTON_AFTER_MS);
    return () => clearTimeout(t);
  }, [connected]);

  if (!connected)
    return (
      <div className="banner" role="status">
        <span>{slow ? 'Lost connection to the server.' : 'Connecting to the server…'}</span>
        {slow && (
          <button className="banner-btn" onClick={reconnect}>
            Reconnect
          </button>
        )}
      </div>
    );

  if (rejoinProblem)
    return (
      <div className="banner" role="alert">
        <span>
          Couldn't get back into room {rejoinProblem.code}: {rejoinProblem.error}
        </span>
        <button className="banner-btn" onClick={reconnect}>
          Reconnect
        </button>
        <button className="banner-btn ghost" title="Dismiss" onClick={dismissRejoinProblem}>
          ✕
        </button>
      </div>
    );

  return null;
}

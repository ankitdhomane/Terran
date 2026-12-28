import { useEffect } from 'react';

/**
 * Keeps the phone's screen on while `on` is true. Browsers drop the lock whenever the page is hidden, so it is
 * asked for again when you come back. Only works over https (or localhost), and quietly does nothing elsewhere.
 */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (done) void got.release();
        else lock = got;
      } catch {
        // Refused, for example in battery saver: the screen just sleeps as usual.
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
}

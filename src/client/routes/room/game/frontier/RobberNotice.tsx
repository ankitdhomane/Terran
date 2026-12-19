import { useEffect, useRef, useState } from 'react';
import type { GameView } from '@shared/engine';

const LOCK_LOG = 'The Robber stays put until the raiders first land.';
const SHOW_MS = 6000;

/**
 * In Frontier the Robber can't move until the raiders' fleet first lands.
 * A banner at the top says so when the game starts and whenever a 7 is rolled before then.
 */
export function RobberNotice({ v }: { v: GameView }) {
  const [text, setText] = useState<string | null>(null);
  const lastPhase = useRef(v.phase);
  const lastLock = useRef(latestLock(v));

  useEffect(() => {
    if (!v.frontier || v.frontier.raids > 0) return;
    let next: string | null = null;
    if (lastPhase.current === 'setup' && v.phase !== 'setup')
      next = "The Robber can't move until the raiders' fleet first lands.";
    const lock = latestLock(v);
    if (lock > lastLock.current) next = "A 7, but the Robber can't move until the raiders' fleet first lands.";
    lastPhase.current = v.phase;
    lastLock.current = lock;
    if (!next) return;
    setText(next);
    const t = setTimeout(() => setText(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [v]);

  if (!text) return null;
  return (
    <div className="robber-notice" role="status">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      {text}
    </div>
  );
}

/** Time of the most recent "Robber stays put" log line, or 0. */
function latestLock(v: GameView): number {
  for (let i = v.log.length - 1; i >= 0; i--) if (v.log[i].text === LOCK_LOG) return v.log[i].t;
  return 0;
}

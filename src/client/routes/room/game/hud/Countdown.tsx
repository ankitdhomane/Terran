import { useEffect, useRef, useState } from 'react';
import { play } from '@client/lib/sound';

/**
 * The turn timer. When it is waiting on you, the last 10 seconds tick, and the last 5 tick faster
 * and higher, so you hear time running out even while looking at your cards.
 */
export function Countdown({ deadline, serverNow, mine = false }: { deadline: number | null; serverNow: number; mine?: boolean }) {
  const offset = useRef(serverNow - Date.now());
  const span = useRef<{ deadline: number | null; total: number }>({ deadline: null, total: 1 });
  useEffect(() => {
    offset.current = serverNow - Date.now();
  }, [serverNow]);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const msLeft = deadline ? Math.max(0, deadline - (Date.now() + offset.current)) : 0;
  const secs = Math.ceil(msLeft / 1000);
  const ticked = useRef<string>('');
  useEffect(() => {
    if (!deadline || !mine || secs < 1 || secs > 10) return;
    const key = `${deadline}:${secs}`;
    if (ticked.current === key) return;
    ticked.current = key;
    play(secs <= 5 ? 'tickUrgent' : 'tick');
  }, [deadline, mine, secs]);
  if (!deadline) return <div className="timer off">No timer</div>;
  if (span.current.deadline !== deadline) span.current = { deadline, total: Math.max(msLeft, 1000) };
  const left = Math.ceil(msLeft / 1000);
  const frac = Math.min(1, msLeft / Math.max(1, span.current.total));
  const C = 2 * Math.PI * 20;
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div className={`timer ${left <= 10 ? 'low' : ''}`} title="Time left for this step">
      <svg viewBox="0 0 48 48" className="timer-ring">
        <circle cx={24} cy={24} r={20} className="track" />
        <circle cx={24} cy={24} r={20} className="bar" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 24 24)" />
      </svg>
      <span className="timer-text">
        {mm}:{ss}
      </span>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';

export function Countdown({ deadline, serverNow }: { deadline: number | null; serverNow: number }) {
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
  if (!deadline) return <div className="timer off">No timer</div>;
  const msLeft = Math.max(0, deadline - (Date.now() + offset.current));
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

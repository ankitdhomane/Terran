import { useEffect, useRef } from 'react';
import type { GameView } from '@shared/engine';

export function LogPanel({ v, hidden }: { v: GameView; hidden: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo(0, ref.current.scrollHeight);
  }, [v.log.length, hidden]);
  const colorOf = Object.fromEntries(v.players.map((p) => [p.id, p.color]));
  return (
    <div className={`log ${hidden ? 'tab-hidden' : ''}`} ref={ref}>
      {v.log.slice(-120).map((l, i) => (
        <div key={i} className="log-line">
          {l.player && <span className="log-dot" style={{ background: colorOf[l.player] }} />}
          <span>{l.text}</span>
        </div>
      ))}
    </div>
  );
}

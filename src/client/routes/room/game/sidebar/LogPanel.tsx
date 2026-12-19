import { useEffect, useRef } from 'react';
import type { GameView } from '@shared/engine';
import { LogText } from '@client/components/LogText';

export function LogPanel({ v, open }: { v: GameView; open: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo(0, ref.current.scrollHeight);
  }, [v.log.length, open]);
  const colorOf = Object.fromEntries(v.players.map((p) => [p.id, p.color]));
  return (
    <div className="log" ref={ref}>
      {v.log.slice(-120).map((l, i) => (
        <div key={i} className="log-line">
          {l.player && <span className="log-dot" style={{ background: colorOf[l.player] }} />}
          <span>
            <LogText text={l.text} />
          </span>
        </div>
      ))}
    </div>
  );
}
